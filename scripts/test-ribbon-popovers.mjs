/** Chạy: node scripts/test-ribbon-popovers.mjs — Chrome/Edge headless, không gọi AI. */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { withPage, waitFor } from './lib/cdp.mjs'

const out = 'eval-out/ribbon-mobile'
mkdirSync(out, { recursive: true })
const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/.strix/**', '**/.rls-audit/**', '**/.claude/**', '**/eval-out/**'] } } })
await server.listen()
const base = server.resolvedUrls.local[0]
const rows = []
try {
  for (const [width, height] of [[320, 640], [375, 812], [768, 640], [1280, 850]]) {
    await withPage(`${base}soan-de`, { width, height }, async ({ evaluate, screenshot }) => {
      const selector = (label) => `[aria-label="${label}"]`
      const click = (sel) => evaluate(`document.querySelector(${JSON.stringify(sel)})?.click()`)
      const pause = () => new Promise((r) => setTimeout(r, 250))
      const find = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
      await waitFor(evaluate, `!![...document.querySelectorAll('button')].find(b=>b.textContent.includes('Đề thi')&&b.textContent.includes('AI'))`, 30000)
      await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Đề thi')&&b.textContent.includes('AI')).click()`)
      await waitFor(evaluate, '!!document.querySelector(".ribbon")', 20000)
      if (width < 640) await click(selector('Tất cả công cụ'))
      await evaluate(`[...document.querySelectorAll('button')].find(b=>b.innerText==='Bố cục').click()`)
      await pause()
      if (!(await find('.rb-paragraph-grid'))) {
        await click('[data-tip="Khoảng cách & thụt lề"]')
        if (!(await find('.rb-paragraph-grid'))) await click('button[data-tip="Thêm công cụ"]')
        await pause()
      }
      const inputs = await evaluate(`[...document.querySelectorAll('.rb-paragraph-grid input')].map(e=>({label:e.getAttribute('aria-label'),x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y}))`)
      assert.equal(inputs.length, 4, `đủ 4 ô số ở ${width}px`)
      assert.equal(inputs[0].x, inputs[2].x, 'cột Trước / Thụt trái')
      assert.equal(inputs[1].x, inputs[3].x, 'cột Sau / Dòng đầu')
      assert.equal(inputs[0].y, inputs[1].y, 'hàng Trước / Sau')
      assert.equal(inputs[2].y, inputs[3].y, 'hàng thụt dòng')
      await evaluate(`document.body.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))`)
      if (!(await find(selector('Lề trang')))) await click('[data-tip="Thiết lập trang"]')
      await click(selector('Lề trang'))
      await pause()
      const menuSel = '[role="menu"][aria-label="Lề trang"]'
      const menu = await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(menuSel)});return {rect:e.getBoundingClientRect().toJSON(),scrollHeight:e.scrollHeight,clientHeight:e.clientHeight}})()`)
      assert.ok(menu.rect.x >= 7 && menu.rect.right <= width - 7, `menu không tràn ngang ${width}`)
      assert.ok(menu.rect.y >= 7 && menu.rect.bottom <= height - 7, `menu không tràn dọc ${width}`)
      assert.equal(await evaluate('document.documentElement.scrollWidth'), width, 'trang không cuộn ngang')
      await evaluate(`document.querySelector(${JSON.stringify(menuSel)}).scrollTop=10000`)
      await pause()
      assert.ok(await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(menuSel)}),i=e.querySelector('input[aria-label="Lề phải (cm)"]');return i.getBoundingClientRect().bottom<=e.getBoundingClientRect().bottom})()`), 'cuộn tới được ô lề cuối')
      await evaluate(`document.querySelector(${JSON.stringify(menuSel)}).scrollTop=0`)
      await pause()
      // Cả pointerdown và mousedown: menu portal không làm nhóm tablet đóng trước khi click.
      const pick = `${menuSel} button:nth-of-type(2)`
      await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(pick)});e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch'}));e.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}))})()`)
      await pause()
      assert.ok(await find(pick), 'mục chọn còn tồn tại sau pointerdown/mousedown')
      await click(pick)
      await pause()
      assert.ok(!(await find(menuSel)), 'chọn mẫu đóng menu')
      if (width < 640) assert.ok(await find('[role="dialog"][aria-label="Công cụ soạn đề"]'), 'giữ bảng công cụ mobile mở')
      await click(selector('Lề trang'))
      await pause()
      assert.equal(await evaluate(`document.querySelector(${JSON.stringify(menuSel+' input[aria-label="Lề trái (cm)"]')}).value`), '1.27', 'mẫu Hẹp đã áp dụng')
      if (width === 375) {
        // Giả lập phần màn hình còn lại khi bàn phím mở.
        await evaluate(`Object.defineProperty(window.visualViewport,'height',{configurable:true,get:()=>480});window.visualViewport.dispatchEvent(new Event('resize'))`)
        await pause()
        const bottom = await evaluate(`document.querySelector(${JSON.stringify(menuSel)}).getBoundingClientRect().bottom`)
        assert.ok(bottom <= 473, 'menu theo visual viewport khi bàn phím mở')
        await evaluate(`delete window.visualViewport.height;window.visualViewport.dispatchEvent(new Event('resize'))`)
        await pause()
      }
      await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`)
      await pause()
      if (width >= 640 && width < 1024) {
        await click('[data-tip="Khoảng cách & thụt lề"]')
        if (!(await find('.rb-paragraph-grid'))) await click('button[data-tip="Thêm công cụ"]')
      }
      await pause()
      writeFileSync(`${out}/layout-${width}.png`, await screenshot())
      rows.push({ width, height, menu, inputs, passed: true })
      console.log(`✓ ${width}px: menu trong màn hình, áp mẫu lề, cuộn tới ô cuối; 4 ô số thẳng hàng`)
    })
  }
  writeFileSync(`${out}/verified.json`, JSON.stringify(rows, null, 2))
} finally {
  await server.close()
}
