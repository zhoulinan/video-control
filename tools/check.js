#!/usr/bin/env node
/**
 * V-001 L3 运行态检查脚本：
 *  1. 启动 FastAPI 后端（uvicorn, 8901）与前端（vite preview, 8902）
 *  2. 探活 /api/health、主页可达、三平台数据可达
 *  3. Edge 无头对四个状态截图（默认/平台切换/排序/空态）并存 docs/reviews/V-001-shot-*.png
 *  4. DOM 核验各状态关键标记（Tab 切换、排序箭头、空态文案、无表格行）
 *  5. Pillow 合成同状态并排图（左：参照区块描述，右：当前截图）→ V-001-side-*.png
 * V-003 追加：工作台页（/workshop）状态截图与 DOM 核验。
 * 退出码非 0 表示有失败项。
 */

import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REVIEW_DIR = resolve(ROOT, 'docs/reviews')
const API = 'http://127.0.0.1:8901'
const WEB = 'http://127.0.0.1:8902'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const SHOT_W = 1440
const SHOT_H = 900
// Windows 上 npm 是 npm.cmd，spawn/execFileSync 不带 shell 时必须显式指定
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm'

const children = []
const failures = []
const notes = []

function fail(msg) {
  failures.push(msg)
  console.error(`  [FAIL] ${msg}`)
}
function note(msg) {
  notes.push(msg)
  console.log(`  [ ok ] ${msg}`)
}

async function httpOk(url, timeoutMs = 5000) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    return res.status === 200
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

async function waitFor(url, label, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await httpOk(url)) return true
    await new Promise((r) => setTimeout(r, 500))
  }
  fail(`${label} 启动超时：${url}`)
  return false
}

function start(cmd, args, cwd, label) {
  // Windows 上 npm.cmd 等批处理脚本必须走 shell spawn
  const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' })
  children.push(child)
  child.stdout.on('data', () => {})
  child.stderr.on('data', () => {})
  console.log(`  [启动] ${label}: ${cmd} ${args.join(' ')}`)
  return child
}

function stopAll() {
  for (const child of children) {
    try {
      if (process.platform === 'win32') {
        execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'])
      } else {
        child.kill('SIGTERM')
      }
    } catch {
      // 已退出
    }
  }
  children.length = 0
}

function edgeRun(args) {
  return execFileSync(EDGE, args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 60000,
    windowsHide: true,
  })
}

/** 无头截图；stderr 中的 JS 错误视为失败（Console 零 Error 门禁）。 */
function edgeScreenshot(url, outFile) {
  mkdirSync(dirname(outFile), { recursive: true })
  let stderr = ''
  try {
    execFileSync(
      EDGE,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--hide-scrollbars',
        `--window-size=${SHOT_W},${SHOT_H}`,
        '--virtual-time-budget=6000',
        `--screenshot=${outFile}`,
        url,
      ],
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000, windowsHide: true },
    )
  } catch (err) {
    stderr = String(err.stderr ?? '')
  }
  const jsErrors = stderr.match(/Uncaught|SyntaxError|TypeError|ReferenceError|Failed to load resource/g)
  if (jsErrors && jsErrors.length > 0) {
    fail(`截图 ${url} 时控制台报错：${jsErrors.join(', ')}`)
  }
  return existsSyncLocal(outFile)
}

function existsSyncLocal(p) {
  return existsSync(p)
}

/** 无头 dump-dom：渲染完成后返回 DOM 字符串。 */
function edgeDumpDom(url) {
  return edgeRun([
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--virtual-time-budget=6000',
    '--dump-dom',
    url,
  ])
}

/** Pillow 合成并排图：左参照区块描述 + 右当前截图。 */
function composeSideBySide(leftTitle, leftPoints, shotFile, outFile, caption) {
  const argv = [
    '-c',
    `
import sys
from PIL import Image, ImageDraw, ImageFont

left_title = sys.argv[1]
left_points = sys.argv[2].split('|')
shot_path = sys.argv[3]
out_path = sys.argv[4]
caption = sys.argv[5]

W_LEFT = 460
W_RIGHT = 1440
H = 900
GAP = 12
BG = (245, 246, 250)

font_title = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 20, index=0)
font_body = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 15, index=0)
font_cap = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 16, index=0)

left = Image.new('RGB', (W_LEFT, H), (255, 255, 255))
d = ImageDraw.Draw(left)
d.rectangle([0, 0, W_LEFT, 44], fill=(37, 69, 140))
d.text((16, 10), '参照拆解（' + left_title + '）', font=font_title, fill=(255, 255, 255))
y = 64
for pt in left_points:
    if pt:
        d.text((16, y), '· ' + pt, font=font_body, fill=(31, 36, 48))
        y += 26
        if y > H - 60:
            break

right = Image.open(shot_path).convert('RGB')
right = right.resize((W_RIGHT, H))
canvas = Image.new('RGB', (W_LEFT + GAP + W_RIGHT + GAP, H + 34), BG)
canvas.paste(left, (0, 34))
canvas.paste(right, (W_LEFT + GAP, 34))
d2 = ImageDraw.Draw(canvas)
d2.text((12, 6), caption, font=font_cap, fill=(31, 36, 48))
canvas.save(out_path)
print('saved', out_path)
`,
    leftTitle,
    leftPoints,
    shotFile,
    outFile,
    caption,
  ]
  const out = execFileSync('python', argv, { cwd: ROOT, encoding: 'utf8', timeout: 60000 })
  note(out.trim())
}

// ---------------------------------------------------------------- 状态定义

const STATES = [
  {
    name: 'default',
    url: `${WEB}/?platform=douyin&range=7`,
    shot: 'V-001-shot-default.png',
    side: 'V-001-side-default.png',
    refTitle: '区块 1/2/3/4 · 正常态',
    refPoints:
      '顶部平台 Tab（抖音/视频号/小红书）|4 张概览卡：播放/点赞/评论/涨粉，等宽网格|播放量趋势折线 + 7/30/90 切换|内容明细表：标题/发布时间/播放/点赞/评论，按播放排序',
    caption: 'V-001 并排对照 · 正常态（抖音 · 7天 · 默认排序）',
    checkDom: (dom) => {
      if (!dom.includes('抖音')) fail('默认态 DOM 缺少平台 Tab「抖音」')
      if (!dom.includes('内容明细')) fail('默认态 DOM 缺少内容明细区块')
      const rows = (dom.match(/<tr>/g) ?? []).length
      if (rows < 6) fail(`默认态明细表行数异常：${rows}`)
      if (!dom.includes('播放量趋势')) fail('默认态 DOM 缺少趋势图区块')
      if (dom.includes('该平台暂无数据')) fail('默认态不应出现空态文案')
    },
  },
  {
    name: 'platform',
    url: `${WEB}/?platform=channels&range=30`,
    shot: 'V-001-shot-platform.png',
    side: 'V-001-side-platform.png',
    refTitle: '区块 1 · 平台切换',
    refPoints: '顶部 Tab 切换平台|切换后概览卡/趋势图/明细表三区数据联动更新|视频号：30 天窗口数据',
    caption: 'V-001 并排对照 · 平台切换态（视频号 · 30天）',
    checkDom: (dom) => {
      if (!dom.includes('视频号')) fail('平台切换态 DOM 缺少「视频号」Tab')
      if (!dom.includes('内容明细')) fail('平台切换态 DOM 缺少内容明细区块')
      if (dom.includes('该平台暂无数据')) fail('平台切换态不应出现空态文案')
    },
  },
  {
    name: 'sort',
    url: `${WEB}/?platform=douyin&range=7&sort=plays_asc`,
    shot: 'V-001-shot-sort.png',
    side: 'V-001-side-sort.png',
    refTitle: '区块 4 · 排序态',
    refPoints: '明细表按播放列排序|排序列高亮 + 方向箭头|再次点击切换升降序',
    caption: 'V-001 并排对照 · 排序态（抖音 · 7天 · 播放升序）',
    checkDom: (dom) => {
      if (!dom.includes('▲')) fail('排序态 DOM 缺少升序箭头')
      if (!dom.includes('内容明细')) fail('排序态 DOM 缺少内容明细区块')
    },
  },
  {
    name: 'empty',
    url: `${WEB}/?platform=xiaohongshu&range=7`,
    shot: 'V-001-shot-empty.png',
    side: 'V-001-side-empty.png',
    refTitle: '空态',
    refPoints: '空态插画 +「该平台暂无数据」文案|不渲染空表格（0 表格）',
    caption: 'V-001 并排对照 · 空态（小红书 · 无数据）',
    checkDom: (dom) => {
      if (!dom.includes('该平台暂无数据')) fail('空态 DOM 缺少空态文案')
      if ((dom.match(/<tbody>/g) ?? []).length > 0) fail('空态不应渲染 tbody 表格')
    },
  },
  {
    name: 'workshop',
    url: `${WEB}/workshop`,
    shot: 'V-003-shot-workshop.png',
    side: 'V-003-side-workshop.png',
    refTitle: 'V-003 · 内容工作台',
    refPoints:
      '导航含「内容工作台」入口|选题卡三字段：选题标题/平台/风格|一键生成按钮（生成中态禁用防重）|稿面编辑器：textarea + 保存/复制|存量稿件区块：时间倒序、查看/复制|缺密钥/引擎不可用态：明确文案不白屏',
    caption: 'V-003 并排对照 · 工作台页（/workshop）',
    checkDom: (dom) => {
      if (!dom.includes('内容工作台')) fail('工作台页 DOM 缺少导航「内容工作台」')
      if (!dom.includes('选题标题')) fail('工作台页 DOM 缺少选题卡字段「选题标题」')
      if (!dom.includes('一键生成')) fail('工作台页 DOM 缺少「一键生成」按钮')
      if (!dom.includes('存量稿件')) fail('工作台页 DOM 缺少存量稿件区块')
      if (!dom.includes('暂无存量稿')) fail('工作台页 DOM 缺少空态文案')
    },
  },
]

// ---------------------------------------------------------------- 主流程

async function main() {
  mkdirSync(REVIEW_DIR, { recursive: true })
  const stale = ['V-001-shot-default.png', 'V-001-shot-platform.png', 'V-001-shot-sort.png', 'V-001-shot-empty.png',
    'V-001-side-default.png', 'V-001-side-platform.png', 'V-001-side-sort.png', 'V-001-side-empty.png',
    'V-003-shot-workshop.png', 'V-003-side-workshop.png']
  for (const f of stale) rmSync(resolve(REVIEW_DIR, f), { force: true })

  console.log('[1/5] 启动后端 uvicorn:8901')
  start('python', ['-m', 'uvicorn', 'src.api.main:app', '--host', '127.0.0.1', '--port', '8901'], ROOT, '后端')
  if (!(await waitFor(`${API}/api/health`, '后端'))) {
    stopAll()
    process.exit(1)
  }
  note('后端 /api/health 可达')

  console.log('[2/5] 构建前端')
  try {
    execFileSync(NPM, ['run', 'build'], { cwd: ROOT, encoding: 'utf8', timeout: 180000, windowsHide: true, shell: process.platform === 'win32' })
    note('vite build 成功')
  } catch (err) {
    fail(`前端构建失败：${String(err.message ?? err).split('\n')[0]}`)
    stopAll()
    process.exit(1)
  }

  console.log('[3/5] 启动前端 vite preview:8902')
  start(NPM, ['run', 'preview'], ROOT, '前端')
  if (!(await waitFor(WEB, '前端'))) {
    stopAll()
    process.exit(1)
  }
  note('前端主页可达')

  console.log('[4/5] API 与三平台数据探活')
  for (const p of ['douyin', 'channels', 'xiaohongshu']) {
    const okOverview = await httpOk(`${API}/api/overview?platform=${p}`)
    const okTrend = await httpOk(`${API}/api/trend?platform=${p}&range=7`)
    const okContents = await httpOk(`${API}/api/contents?platform=${p}&range=7`)
    if (okOverview && okTrend && okContents) note(`平台 ${p}：overview/trend/contents 均可达`)
    else fail(`平台 ${p} 数据接口不可达（overview=${okOverview}, trend=${okTrend}, contents=${okContents}）`)
  }

  console.log('[5/5] 状态截图 + DOM 核验 + 并排合成')
  for (const st of STATES) {
    const shotFile = resolve(REVIEW_DIR, st.shot)
    const okShot = edgeScreenshot(st.url, shotFile)
    if (!okShot) {
      fail(`截图未生成：${st.shot}`)
      continue
    }
    note(`截图 ${st.shot} 已生成`)
    const dom = edgeDumpDom(st.url)
    st.checkDom(dom)
    composeSideBySide(st.refTitle, st.refPoints, shotFile, resolve(REVIEW_DIR, st.side), st.caption)
  }

  stopAll()

  console.log('\n===== 检查结果 =====')
  for (const n of notes) console.log(n)
  if (failures.length > 0) {
    console.log(`\n失败 ${failures.length} 项：`)
    for (const f of failures) console.log(`  - ${f}`)
    process.exit(1)
  }
  console.log('\n全部检查通过：服务启动、主页可达、三 Tab 可切换、四状态截图与并排图齐全、DOM 核验通过、控制台零 Error。')
}

process.on('exit', stopAll)
main().catch((err) => {
  console.error('check.js 异常：', err)
  stopAll()
  process.exit(1)
})
