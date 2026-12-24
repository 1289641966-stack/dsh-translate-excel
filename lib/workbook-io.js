import { createHash, randomBytes } from 'node:crypto'
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises'
import path from 'node:path'
import { PluginError } from './errors.js'

/** SHA-256 used to verify that a workbook is still the exact version we read. */
export function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex')
}

/**
 * Write a sibling temporary file, optionally verify the destination still has
 * the expected content, then atomically replace it. Exported for unit tests.
 */
export async function atomicWriteFile(target, data, options = {}) {
  const directory = path.dirname(target)
  await mkdir(directory, { recursive: true })
  const temporary = path.join(directory, `.${path.basename(target)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`)
  let handle
  try {
    handle = await open(temporary, 'wx',0o600)
    await handle.writeFile(data)
    await handle.sync()
    await handle.close()
    handle = undefined
    if (options.expectedHash !== undefined) {
      let current
      try {
        current = await readFile(target)
      } catch {
        throw new PluginError('WORKBOOK_CHANGED', '词汇表刚刚被其它程序修改，本次未写入，请重新发送翻译。', 409)
      }
      if (sha256Hex(current) !== options.expectedHash) {
        throw new PluginError('WORKBOOK_CHANGED', '词汇表刚刚被其它程序修改，本次未写入，请重新发送翻译。', 409)
      }
    }
    await rename(temporary, target)
  } catch (error) {
    if (handle) await handle.close().catch(() => {})
    await unlink(temporary).catch(() => {})
    throw error
  }
}

export function sameLocalPath(first, second) {
  const a = path.resolve(first)
  const b = path.resolve(second)
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
}

/** Create a brand-new sibling file and verify the copy before any config change. */
export async function writeVerifiedNewFile(target, data, logWarning = console.warn) {
  let handle
  let created = false
  try {
    handle = await open(target, 'wx',0o600)
    created = true
    await handle.writeFile(data)
    await handle.sync()
    await handle.close()
    handle = undefined
    const written = await readFile(target)
    if (sha256Hex(written) !== sha256Hex(data)) throw new Error('workbook copy verification failed')
  } catch (error) {
    if (handle) await handle.close().catch(() => {})
    if (created) await unlink(target).catch(cleanupError => logWarning('Could not remove an incomplete workbook copy:', cleanupError?.message || cleanupError))
    throw error
  }
}
