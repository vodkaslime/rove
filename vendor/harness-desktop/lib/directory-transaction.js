/** Original Harness desktop directory transaction and process lock. */
import { closeSync, existsSync, fsyncSync, ftruncateSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { basename, dirname, isAbsolute, relative, sep } from 'node:path';
function writeJson(path, value) {
    writeFileSync(path, `${JSON.stringify(value, undefined, 2)}\n`, { mode: 0o600 });
}
function readJson(path) {
    return JSON.parse(readFileSync(path, 'utf8'));
}
function isRecord(value) {
    return typeof value === 'object' && value !== null;
}
function isDescendant(root, target) {
    const child = relative(root, target);
    return child !== '' && child !== '..' && !child.startsWith(`..${sep}`) && !isAbsolute(child);
}
function removeOwnedDirectory(path) {
    if (!existsSync(path))
        return;
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) {
        unlinkSync(path);
        return;
    }
    if (!stat.isDirectory())
        throw new Error(`directory transaction: owned directory path is not a directory: ${path}`);
    rmSync(path, { recursive: true });
}
export class DirectoryTransaction {
    paths;
    constructor(paths) {
        this.paths = paths;
    }
    recover() {
        if (!existsSync(this.paths.pending))
            return;
        const value = readJson(this.paths.pending);
        if (!isRecord(value) || value.schemaVersion !== 1
            || typeof value.id !== 'string' || typeof value.stagingProfile !== 'string'
            || !isDescendant(this.paths.staging, value.stagingProfile)
            || (value.step !== 'prepared' && value.step !== 'active-moved' && value.step !== 'staging-activated')) {
            throw new Error(`directory transaction: invalid activation journal ${this.paths.pending}`);
        }
        const pending = {
            schemaVersion: 1,
            id: value.id,
            stagingProfile: value.stagingProfile,
            step: value.step,
        };
        if (!existsSync(this.paths.profile) && existsSync(this.paths.rollback)) {
            mkdirSync(dirname(this.paths.profile), { recursive: true });
            renameSync(this.paths.rollback, this.paths.profile);
        }
        removeOwnedDirectory(pending.stagingProfile);
        unlinkSync(this.paths.pending);
    }
    async activate(stagingProfile, hooks) {
        const pending = {
            schemaVersion: 1,
            id: basename(dirname(stagingProfile)),
            stagingProfile,
            step: 'prepared',
        };
        writeJson(this.paths.pending, pending);
        await hooks.beforeActivate();
        let activeMoved = false;
        try {
            removeOwnedDirectory(this.paths.rollback);
            mkdirSync(dirname(this.paths.rollback), { recursive: true, mode: 0o700 });
            writeJson(this.paths.pending, { ...pending, step: 'active-moved' });
            if (existsSync(this.paths.profile)) {
                renameSync(this.paths.profile, this.paths.rollback);
                activeMoved = true;
            }
            mkdirSync(dirname(this.paths.profile), { recursive: true, mode: 0o700 });
            writeJson(this.paths.pending, { ...pending, step: 'staging-activated' });
            renameSync(stagingProfile, this.paths.profile);
            await hooks.afterActivate();
            unlinkSync(this.paths.pending);
        }
        catch (error) {
            if (existsSync(this.paths.profile))
                removeOwnedDirectory(this.paths.profile);
            if (activeMoved && existsSync(this.paths.rollback))
                renameSync(this.paths.rollback, this.paths.profile);
            if (existsSync(this.paths.pending))
                unlinkSync(this.paths.pending);
            await hooks.afterActivate().catch(() => undefined);
            throw error;
        }
    }
}
export class TransactionLock {
    paths;
    lockDescriptor;
    constructor(paths) {
        this.paths = paths;
    }
    writeLockOwner(pid) {
        const descriptor = this.lockDescriptor;
        if (descriptor === undefined)
            throw new Error('directory transaction: package transaction lost its lock');
        const content = Buffer.from(`${String(pid)}\n`);
        ftruncateSync(descriptor, 0);
        writeSync(descriptor, content, 0, content.byteLength, 0);
        fsyncSync(descriptor);
    }
    async withLock(operation) {
        mkdirSync(this.paths.root, { recursive: true, mode: 0o700 });
        let descriptor;
        try {
            descriptor = openSync(this.paths.lock, 'wx', 0o600);
        }
        catch (error) {
            if (error.code === 'EEXIST') {
                const lock = lstatSync(this.paths.lock);
                if (lock.isSymbolicLink() || !lock.isFile()) {
                    throw new Error('directory transaction: package transaction lock is not a regular file');
                }
                const owner = Number.parseInt(readFileSync(this.paths.lock, 'utf8').trim(), 10);
                let active = !Number.isSafeInteger(owner) || owner <= 0;
                if (!active) {
                    try {
                        process.kill(owner, 0);
                        active = true;
                    }
                    catch (signalError) {
                        active = signalError.code !== 'ESRCH';
                    }
                }
                if (active)
                    throw new Error('directory transaction: another package transaction is active');
                unlinkSync(this.paths.lock);
                descriptor = openSync(this.paths.lock, 'wx', 0o600);
            }
            else {
                throw error;
            }
        }
        try {
            this.lockDescriptor = descriptor;
            this.writeLockOwner(process.pid);
            return await operation();
        }
        finally {
            this.lockDescriptor = undefined;
            closeSync(descriptor);
            unlinkSync(this.paths.lock);
        }
    }
}
