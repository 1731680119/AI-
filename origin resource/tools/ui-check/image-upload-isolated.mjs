/** 在隔离 Electron/后端中验证图片选择、预览和重传，不调用远程模型。 */
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'
import { connect } from './cdp.mjs'

const backend = fileURLToPath(new URL('../../backend/', import.meta.url))
const source = fileURLToPath(new URL('../../../source/', import.meta.url))
const qa = await fs.mkdtemp(path.join(os.tmpdir(), 'chatbot-image-ui-'))
const freePort = () => new Promise(resolve => {
  const server = net.createServer().listen(0, '127.0.0.1', () => {
    const port = server.address().port
    server.close(() => resolve(port))
  })
})
const port = await freePort(), debugPort = await freePort()
const env = { ...process.env, CHATBOT_DATA_DIR: path.join(qa, 'data'),
  CHATBOT_LOG_DIR: path.join(qa, 'logs'), PYTHON_DOTENV_DISABLED: '1', OPENAI_API_KEY: '',
  CHATBOT_FRONTEND_DIST: fileURLToPath(new URL('../../frontend/dist/', import.meta.url)) }
delete env.ELECTRON_RUN_AS_NODE
const fixture = spawnSync(path.join(backend, '.venv/Scripts/python.exe'), ['-c',
  `from PIL import Image; import sys; from pathlib import Path; p=Path(sys.argv[1]); Image.new('RGB',(240,120),'red').save(p/'sample.tiff'); (p/'invalid.tiff').write_bytes(b'bad image')`, qa], { env, windowsHide: true })
assert.equal(fixture.status, 0, fixture.stderr.toString())
const packaged = process.argv.includes('--packaged')
const service = spawn(packaged ? path.join(backend, 'dist/chatbot-backend.exe') : path.join(backend, '.venv/Scripts/python.exe'),
  [...(packaged ? [] : ['desktop_server.py']), '--port', String(port)], { cwd: backend, env, windowsHide: true, stdio: 'ignore' })
let electron, cdp
const base = `http://127.0.0.1:${port}`
const checks = []
try {
  const deadline = Date.now() + 60000
  while (true) {
    try { if ((await fetch(base + '/api/health')).ok) break } catch {}
    assert(Date.now() < deadline && service.exitCode === null, 'isolated backend did not start')
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  await fs.writeFile(path.join(qa, 'package.json'), JSON.stringify({ name: 'image-qa', version: '1.0.0', main: 'main.cjs' }))
  await fs.writeFile(path.join(qa, 'main.cjs'), `const {app,BrowserWindow}=require('electron');
    app.setPath('userData', ${JSON.stringify(path.join(qa, 'electron-data'))});
    app.whenReady().then(()=>{const win=new BrowserWindow({show:false,width:1280,height:960,webPreferences:{backgroundThrottling:false,offscreen:true}});win.loadURL(${JSON.stringify(base)});});
    app.on('window-all-closed',()=>app.quit());`)
  electron = spawn(path.join(source, 'node_modules/electron/dist/electron.exe'), [qa, `--remote-debugging-port=${debugPort}`],
    { env, windowsHide: true, stdio: 'ignore' })
  cdp = await connect({ port: debugPort, waitMs: 30000 })
  const wait = async expression => {
    const limit = Date.now() + 10000
    while (!await cdp.eval(expression)) {
      assert(Date.now() < limit, `Timed out: ${expression}`)
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
  const upload = async (selector, name = 'sample.tiff') => {
    const { root } = await cdp.send('DOM.getDocument')
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })
    await cdp.send('DOM.setFileInputFiles', { nodeId, files: [path.join(qa, name)] })
  }
  const loaded = selector => wait(`(()=>{const im=document.querySelector(${JSON.stringify(selector)});return im?.complete && im.naturalWidth>0})()`)
  await cdp.waitFor('.mode-switch button', { timeout: 15000 })
  await cdp.click('.mode-switch button:nth-child(2)')
  await cdp.waitFor('.image-tabs')
  await cdp.click('.image-tabs button:nth-child(2)')
  const main = '.image-upload-zone input[type=file]', ref = '.reference-zone input[type=file]'
  await upload(main)
  await loaded('.image-upload-preview img')
  assert.equal(await cdp.eval(`document.querySelector('${main}').value`), '')
  checks.push('TIFF main image decodes and file input resets')
  await cdp.click('.image-upload-preview .remove')
  await cdp.waitFor('.upload-placeholder')
  await upload(main)
  await loaded('.image-upload-preview img')
  checks.push('Same TIFF can be selected again after removing main image')
  await upload(ref)
  await loaded('.reference-thumb img')
  await cdp.click('.reference-thumb .remove')
  await upload(ref)
  await loaded('.reference-thumb img')
  checks.push('TIFF reference preview and same-file reupload work')
  await cdp.click('.image-upload-preview .remove')
  await upload(main, 'invalid.tiff')
  await cdp.waitFor('.upload-placeholder')
  await wait(`document.body.innerText.includes('无法读取图片')`)
  await upload(main)
  await loaded('.image-upload-preview img')
  checks.push('Invalid image gives readable error and permits retry')
  await cdp.eval(`window.__imageFetch=window.fetch; window.fetch=(url,init)=>String(url).endsWith('/images/preview') ? new Promise(resolve=>{window.__releasePreview=()=>window.__imageFetch(url,init).then(resolve)}) : window.__imageFetch(url,init)`)
  await cdp.click('.image-upload-preview .remove')
  await upload(main)
  await cdp.waitFor('.image-upload-preview .remove')
  await cdp.click('.image-upload-preview .remove')
  await cdp.eval(`window.__releasePreview(); window.fetch=window.__imageFetch`)
  await cdp.settle(600)
  assert.equal(await cdp.eval(`!!document.querySelector('.image-upload-preview')`), false)
  checks.push('Removing during preview prevents late response from restoring image')
  await cdp.eval(`(async()=>{const raw=await(await window.__imageFetch('/api/health')).text(); const form=new FormData(); /* files are supplied below through the native input */ })()`)
  await upload(main)
  await loaded('.image-upload-preview img')
  await cdp.click('.mode-switch button:first-child')
  await cdp.click('.mode-switch button:nth-child(2)')
  await loaded('.image-upload-preview img')
  await loaded('.reference-thumb img')
  checks.push('Previews survive switching pages')
  assert.deepEqual(cdp.consoleLog.filter(entry => entry.level === 'exception'), [])
  await fs.writeFile(path.join(qa, 'result.json'), JSON.stringify({ packaged, checks }, null, 2))
  console.log(JSON.stringify({ qa, packaged, checks }, null, 2))
} finally {
  if (cdp) { try { await cdp.eval('window.close()') } catch {} cdp.close() }
  for (const child of [electron, service]) if (child && child.exitCode === null)
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
}
