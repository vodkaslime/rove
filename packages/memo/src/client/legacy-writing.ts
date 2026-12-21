/** Remove retired, unsubmitted memo recovery data; committed memos are untouched. */
export async function discardLegacyMemoWriting(root: string) {
  localStorage.removeItem('rove.memos.drafts.v1.' + encodeURIComponent(root))
  if (!(await indexedDB.databases()).some(database => database.name === 'rove.memos.uploads')) return
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rove.memos.uploads')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    if (!db.objectStoreNames.contains('files')) return
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite'), store = tx.objectStore('files')
      const cursor = store.index('root').openCursor(root)
      cursor.onsuccess = () => { const item = cursor.result; if (item) { item.delete(); item.continue() } }
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      tx.onerror = () => {}
    })
  } finally { db.close() }
}
