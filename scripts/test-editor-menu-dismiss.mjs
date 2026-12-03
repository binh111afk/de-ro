/** Cần dev server 5184. Kiểm popup trên slide/đề bằng pointerdown, không gọi AI. */
import assert from 'node:assert/strict'
import { withPage, waitFor } from './lib/cdp.mjs'
const base = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:5184'
let checked = 0
for (const kind of ['Slide', 'Đề thi']) {
  await withPage(`${base}/soan-de`, { width: 1440, height: 950 }, async ({ evaluate }) => {
    const pause = () => new Promise((r) => setTimeout(r, 180))
    const exists = (s) => evaluate(`!!document.querySelector(${JSON.stringify(s)})`)
    const click = (s) => evaluate(`document.querySelector(${JSON.stringify(s)})?.click()`)
    const outside = async () => {
      await evaluate(kind === 'Slide' ? `(()=>{const e=document.querySelector('.slide-frame [data-el-id]'),r=e.getBoundingClientRect();e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,button:0,pointerId:1,pointerType:'mouse',clientX:r.left+10,clientY:r.top+10}));window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1,pointerType:'mouse'}))})()` : `(()=>{const e=document.querySelector('.tiptap');e.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation()},{once:true});e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch'}))})()`)
      await pause()
    }
    await waitFor(evaluate, `!![...document.querySelectorAll('button')].find(b=>b.textContent.includes(${JSON.stringify(kind)})&&b.textContent.includes('AI'))`, 20000)
    await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes(${JSON.stringify(kind)})&&b.textContent.includes('AI')).click()`)
    await waitFor(evaluate, kind === 'Slide' ? `!!document.querySelector('.slide-frame [data-el-id]')` : `!!document.querySelector('.tiptap')`, 20000)
    await outside()
    for (const label of ['Phông chữ','Cỡ chữ']) {
      await outside()
      const trigger = `button.gs-dd-trigger[aria-label="${label}"]`
      await click(trigger)
      await pause()
      assert.ok(await exists('.gs-dd-pop'), `${kind}: ${label} mở`)
      await outside()
      assert.ok(!(await exists('.gs-dd-pop')), `${kind}: ${label} đóng dù pointerdown bị chặn`)
      await click(trigger)
      await pause()
      const picked = await evaluate(`(()=>{const e=document.querySelector('.gs-dd-pop [role="option"]:not([aria-selected="true"]):not(.disabled)');const label=e.querySelector('.gs-dd-label').textContent;e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch'}));return label})()`)
      assert.ok(await exists('.gs-dd-pop'), 'pointerdown trong menu không đóng nhầm')
      await evaluate(`document.querySelector('.gs-dd-pop [role="option"]:not([aria-selected="true"]):not(.disabled)').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}))`)
      await pause()
      assert.ok(!(await exists('.gs-dd-pop')), 'chọn mục đóng dropdown')
      assert.ok(await evaluate(`document.querySelector(${JSON.stringify(trigger)}).textContent.includes(${JSON.stringify(picked)})`), 'giá trị mới được áp dụng')
      await click(trigger)
      await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`)
      await pause()
      assert.ok(!(await exists('.gs-dd-pop')), 'Escape đóng dropdown kể cả focus ở editor')
      checked++
      console.log(`✓ ${kind}: ${label} — đóng ngoài, chọn bên trong, Escape`)
    }
    for (const tab of kind === 'Slide' ? ['Trang chủ','Chèn','Thiết kế'] : ['Trang chủ','Chèn','Bố cục']) {
      await outside()
      await evaluate(`[...document.querySelectorAll('button')].find(b=>b.innerText===${JSON.stringify(tab)})?.click()`)
      await pause()
      const wrappers = kind === 'Slide' ? '.slide-ribbon .rb-drop-wrap' : '.ribbon .rb-drop,.ribbon .rb-color-drop'
      const menus = await evaluate(`(()=>{const ws=[...document.querySelectorAll(${JSON.stringify(wrappers)})];return ws.flatMap((w,i)=>{const b=w.querySelector('.rb-color-caret')??w.querySelector('button');return b&&!b.disabled&&b.getBoundingClientRect().width>0?[{index:i,label:b.getAttribute('aria-label')??b.getAttribute('data-tip')??b.innerText}]:[]})})()`)
      for (const m of menus) {
        await evaluate(`(()=>{const w=document.querySelectorAll(${JSON.stringify(wrappers)})[${m.index}];(w.querySelector('.rb-color-caret')??w.querySelector('button')).click()})()`)
        await pause()
        const pop = kind === 'Slide' ? '.slide-ribbon-menu' : '.rb-color-menu,.rb-drop-menu'
        // Một số wrapper là công cụ thực thi trực tiếp, không có popup.
        if (!(await exists(pop))) continue
        await outside()
        assert.ok(!(await exists(pop)), `${kind}/${tab}/${m.label}: đóng khi bấm editor`)
        checked++
        console.log(`✓ ${kind}/${tab}: ${m.label}`)
      }
    }
    await click('.file-menu__btn')
    await pause()
    assert.ok(await exists('.file-menu__pop'), `${kind}: mở menu Tệp`)
    await outside()
    assert.ok(!(await exists('.file-menu__pop')), `${kind}: Tệp đóng khi bấm editor`)
    checked++
    console.log(`✓ ${kind}: Tệp`)
  })
}
console.log(`Đã kiểm ${checked} menu/nhóm menu`)
