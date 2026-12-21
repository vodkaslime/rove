"""Independent WebDAV acceptance server; never part of the Rove runtime."""
import json
import io
import os
import signal
import sys
import time
from cheroot.wsgi import Server
from wsgidav.wsgidav_app import WsgiDAVApp

if os.environ.get('ROVE_TEST_WEBDAV_DELAY_CREATE') == '1':
    from wsgidav.fs_dav_provider import FolderResource
    original_create = FolderResource.create_collection
    def delayed_create(resource, name):
        if name == 'rove-notes-sync-v1':
            time.sleep(0.15)
        return original_create(resource, name)
    FolderResource.create_collection = delayed_create

application = WsgiDAVApp({
    'provider_mapping': {'/': sys.argv[1]},
    'simple_dc': {'user_mapping': {'*': {'rove-sync-test': {
        'password': os.environ['ROVE_TEST_WEBDAV_PASSWORD'], 'roles': []}}}},
    'http_authenticator': {'accept_basic': True, 'accept_digest': False, 'default_to_digest': False},
    'logging': {'enable': False}, 'verbose': 0,
})
behavior = json.loads(os.environ.get('ROVE_TEST_WEBDAV_BEHAVIOR', '{}'))

def observed_application(environ, start_response):
    method, path = environ['REQUEST_METHOD'], environ['PATH_INFO']
    refresh = method == 'LOCK' and int(environ.get('CONTENT_LENGTH') or 0) == 0
    def emit(phase, status=None):
        print(json.dumps({'event': {'method': method, 'path': path,
            'phase': phase, 'refresh': refresh, 'status': status,
            'time': time.monotonic()}}), flush=True)
    emit('request')
    if method == 'LOCK' and behavior.get('lockSeconds'):
        environ['HTTP_TIMEOUT'] = 'Second-' + str(behavior['lockSeconds'])
    if refresh:
        time.sleep(behavior.get('refreshDelay', 0))
        if behavior.get('rejectRefresh'):
            emit('response', 412)
            start_response('412 Precondition Failed', [('Content-Length', '0')])
            return []
    wait = behavior.get('historyDelay', 0) if method == 'PUT' and '/history/' in path else 0
    if method == 'PUT' and path.endswith('/index.json'):
        local_path = os.path.join(sys.argv[1], path.lstrip('/'))
        if os.path.isfile(local_path) and os.path.getsize(local_path) > 0:
            wait = behavior.get('publishDelay', 0)
    if wait:
        # Retain the received body even if the client disconnects while waiting.
        # WsgiDAV must still reject a released/expired token before writing it.
        environ['wsgi.input'] = io.BytesIO(environ['wsgi.input'].read(int(environ.get('CONTENT_LENGTH') or 0)))
        time.sleep(wait)
    def response(status, headers, exc_info=None):
        emit('response', int(status.split()[0]))
        return start_response(status, headers, exc_info)
    content = application(environ, response)
    if method == 'LOCK' and not refresh and behavior.get('lockResponseDelay'):
        received = list(content)
        if hasattr(content, 'close'):
            content.close()
        time.sleep(behavior.get('lockResponseDelay', 0))
        return received
    return content

server = Server(('127.0.0.1', int(sys.argv[2]) if len(sys.argv) > 2 else 0), observed_application)
signal.signal(signal.SIGTERM, lambda *_: server.stop())
server.prepare()
print(json.dumps({'port': server.socket.getsockname()[1]}), flush=True)
server.serve()
