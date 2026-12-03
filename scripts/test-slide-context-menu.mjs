/** Cần dev server: npm run dev -- --port 5184 --host 127.0.0.1. Không gọi AI. */
import assert from 'node:assert/strict'
import { withPage, waitFor } from './lib/cdp.mjs'

await withPage(`${process.env.TEST_BASE_URL ?? 'http://127.0.0.1:5184'}/soan-de`, { width: 1280, height: 850 }, async ({ evaluate }) => {
  const menu = '[data-ctx-menu]'
  const pause = () => new Promise((r) => setTimeout(r, 80))
  const isOpen = () => evaluate(`!!document.querySelector('${menu}')`)
  const clickItem = (label) => evaluate(`[...document.querySelectorAll('${menu} button')].find(b=>b.querySelector('.rb-color-item__label')?.textContent.trim()===${JSON.stringify(label)})?.click()`)
  const open = async () => {
    await evaluate(`(()=>{const e=document.querySelector('.slide-frame [data-el-id]');const r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+20,clientY:r.top+20}))})()`)
    await pause()
    assert.ok(await isOpen(), 'chuột phải mở menu')
  }
  await waitFor(evaluate, `!![...document.querySelectorAll('button')].find(b=>b.textContent.includes('Slide')&&b.textContent.includes('AI'))`, 20000)
  await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Slide')&&b.textContent.includes('AI')).click()`)
  await waitFor(evaluate, `!!document.querySelector('.slide-frame [data-el-id]')`, 20000)
  await open()
  await clickItem('Nhân bản')
  await waitFor(evaluate, `document.querySelectorAll('.slide-frame [data-el-id]').length===2`, 5000)
  assert.ok(!(await isOpen()), 'chọn lệnh vẫn đóng menu và nhân bản đúng')
  await open()
  // startDrag thật gọi preventDefault/stopPropagation; không phát mousedown tương thích.
  const selected = await evaluate(`(()=>{const e=document.querySelectorAll('.slide-frame [data-el-id]')[1];const r=e.getBoundingClientRect();e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,button:0,pointerId:1,pointerType:'mouse',clientX:r.left+20,clientY:r.top+20}));window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1,pointerType:'mouse'}));return e.dataset.elId})()`)
  await pause()
  assert.ok(!(await isOpen()), 'chọn thành phần khác đóng menu dù pointerdown bị chặn')
  assert.ok(await evaluate(`document.querySelector('[data-el-chrome="${selected}"]')!==null || document.querySelector('[data-el-id="${selected}"]').style.outline.includes('solid')`), 'thành phần mới vẫn được chọn')
  await open()
  await evaluate(`(()=>{const b=[...document.querySelectorAll('${menu} button')].find(b=>b.textContent.trim()==='Lớp');b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch'}));b.click()})()`)
  await pause()
  assert.equal(await evaluate(`document.querySelectorAll('${menu}').length`), 2, 'bấm trong menu giữ menu và mở menu con')
  await evaluate(`document.querySelector('${menu} + div ${menu} button')?.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch'}))`)
  assert.ok(await isOpen(), 'bấm trong menu con không bị coi là ngoài menu')
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`)
  await pause()
  assert.ok(!(await isOpen()), 'Escape đóng menu gốc và menu con')
  await open()
  await evaluate(`document.querySelector('.slide-frame').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,button:0,pointerType:'touch'}));window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch'}))`)
  await pause()
  assert.ok(!(await isOpen()), 'bấm nền bằng cảm ứng đóng menu')
  console.log('✓ Menu slide: đổi thành phần, bấm nền, cảm ứng, menu con, lệnh Nhân bản và Escape đều qua')
})
