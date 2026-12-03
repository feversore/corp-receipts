const key=document.body.dataset.screen;
const go=id=>location.assign(id+'.html');
// Coding-list pages use fixed sample photos and rows. Their page ID identifies the sample set.
const stagePages = { photos: ['photos', 'demo', 'empty'], review: ['review', 'read-review'] };
const errorStage = { 'scan-error': 'photos', 'no-eligible': 'photos', 'save-error': 'review', reauth: 'review' };
const categories = { lunch: '중식대', meet: '일반회의비', night: '야근식대' };
const storagePrefix = 'receipt-markup:';
function readPreview(name) {
  try { return JSON.parse(sessionStorage.getItem(storagePrefix + name)); } catch { return null; }
}
function writePreview(name, value) {
  try { sessionStorage.setItem(storagePrefix + name, JSON.stringify(value)); } catch { /* Default sample still works. */ }
}
function returnToWork(stage) {
  const saved = readPreview(stage);
  const page = stagePages[stage].includes(saved?.page) ? saved.page : stage;
  writePreview('category', saved?.category || 'lunch');
  location.replace(page + '.html?restored=1');
}
const query = new URLSearchParams(location.search);
const activeStage = Object.keys(stagePages).find(stage => stagePages[stage].includes(key));
if (activeStage) {
  const category = readPreview('category') || 'lunch';
  const label = categories[category] || categories.lunch;
  document.querySelectorAll('.receipt-meta').forEach(node => {
    if (node.firstChild?.nodeType === 3) node.firstChild.textContent = label + ' ';
  });
  document.querySelectorAll('.gallery img[alt], .photo-plus[aria-label]').forEach(node => {
    const attr = node.hasAttribute('alt') ? 'alt' : 'aria-label';
    node.setAttribute(attr, node.getAttribute(attr).replace('중식대', label));
  });
  if (query.has('restored')) document.querySelector('.shell h1')?.focus();
  writePreview(activeStage, { page: key, category });
}
const targets={'budget-back':'budget','keep-device':'admin-list','revoke-device':'admin',home:'home',photos:'photos',review:'review',settings:'settings','edit-card':'edit',reset:'reset',upload:'upload-done',submit:'saving',remove:'empty',reauth:'login','error-back':key==='scan-error'||key==='no-eligible'?'photos':'review','cancel-popup':'settings',confirm:key==='done'||key==='reset'?'home':'review',add:key==='home'?'home-menu':'photo-menu',category:'photos',pick:'photos'};
const captions={'인트라넷 연결':'connecting','접속 승인':'login','승인 확인':'card','등록':'home','설정 저장':'settings','다시 연결':'connect','연결 상태 확인':'connecting','다시 로그인':'login','예산 조회 테스트':'budget-error','예시 판독 결과 확인':'sample-result','이 기기 승인':'admin-list','승인 해제':'admin-revoke','관리자 계정으로 로그인':'admin','회사 로그인 화면 열기 ↗':'login','취소':'connect','확인':'approval'};
const loadingStates = {
  connecting: { label: '인트라넷 연결 중', next: 'origin' },
  scanning: { label: '영수증 판독 중', next: 'upload-done' },
  saving: { label: '인트라넷 등록 중', next: 'done' },
  authenticating: { label: '로그인 확인 중', next: 'approval' },
  checking: { label: '기기 승인 확인 중', next: 'card' }
};
function showLoading(state) {
  const shell = document.querySelector('.shell');
  if (shell.inert) return;
  if (state === loadingStates.saving && shell.querySelector('.receipts')) {
    shell.classList.add('saving-receipts');
    shell.inert = true;
    const button = shell.querySelector('[data-act="submit"]');
    button.disabled = true;
    button.textContent = state.label;
    const status = document.createElement('p');
    status.className = 'saving-announcement';
    status.setAttribute('role', 'status');
    document.body.append(status);
    status.textContent = state.label;
    window.setTimeout(() => location.replace(state.next + '.html'), 1600);
    return;
  }
  const layer = document.createElement('div');
  layer.className = 'busy-layer';
  layer.setAttribute('role', 'status');
  layer.setAttribute('aria-label', state.label);
  layer.innerHTML = '<span class="busy-spinner" aria-hidden="true"></span>';
  document.querySelector('.shell').inert = true;
  document.body.append(layer);
  window.setTimeout(() => location.replace(state.next + '.html'), 1600);
}
async function copyCode(button) {
  const code = document.querySelector('#device-code');
  const status = document.querySelector('.copy-result');
  try {
    await navigator.clipboard.writeText(code.textContent);
    status.textContent = '복사됨';
  } catch {
    const selection = window.getSelection();
    selection.selectAllChildren(code);
    status.textContent = '선택된 코드를 복사해 주세요.';
  }
}
const previewState = new URLSearchParams(location.search).get('loading');
if (Object.hasOwn(loadingStates, previewState)) showLoading(loadingStates[previewState]);
document.addEventListener('submit',e=>e.preventDefault());
document.addEventListener('click',e=>{const b=e.target.closest('button,a');if(!b){if(e.target.classList.contains('overlay')&&!e.target.classList.contains('popup-overlay'))go(key==='home-menu'?'home':'photos');return}if(b.closest('.guide-back, #preview-login, .login-recovery'))return;e.preventDefault();if (b.dataset.category && Object.hasOwn(categories, b.dataset.category)) writePreview('category', b.dataset.category);
if (b.dataset.act === 'error-back' && errorStage[key]) return returnToWork(errorStage[key]);
if (key === 'reauth' && b.dataset.act === 'reauth') return location.assign('login.html?resume=review');
if (key === 'login' && query.get('resume') === 'review' && b.matches('.account .primary')) return returnToWork('review');
const next=targets[b.dataset.act]||captions[b.textContent.trim()];if(b.hasAttribute('data-copy')) return copyCode(b);
const busy = b.dataset.act === 'upload' ? 'scanning' : key === 'login' && next === 'approval' ? 'authenticating' : key === 'approval' && next === 'card' ? 'checking' : next;
if(Object.hasOwn(loadingStates,busy)) showLoading(loadingStates[busy]); else if(next) go(next)});
document.querySelectorAll('input').forEach(n=>{n.readOnly=true;n.autocomplete='off'});
if(key==='photo-menu'){const p=document.querySelector('.attachment'),b=document.querySelector('.photo-plus');function position(){const r=b.getBoundingClientRect();p.style.left=Math.max(8,Math.min(innerWidth-p.offsetWidth-8,r.right-p.offsetWidth))+'px';p.style.top=Math.max(8,r.top-p.offsetHeight-8)+'px';p.classList.add('anchored')}position();addEventListener('resize',position)}
if (key === 'admin-revoke') {
  const dialog = document.querySelector('#revoke-confirm');
  dialog.addEventListener('cancel', () => go('admin-list'));
  dialog.showModal();
}
