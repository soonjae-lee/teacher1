// ── 전역 상태 ──
let settings = {};
let currentLedgerId = null;
let serverIPs = [];

// ── 초기화 ──
async function init() {
  await loadSettings();
  await loadDashboard();
  await fetchServerInfo();
}

async function fetchServerInfo() {
  try {
    const res = await fetch('/api/server-info');
    const data = await res.json();
    serverIPs = data.ips || [];
  } catch(e) {}
}

// ── 설정 ──
async function loadSettings() {
  const res = await fetch('/api/settings');
  settings = await res.json();
  applySettings();
}

function applySettings() {
  document.title = settings.systemTitle || '전자서명 시스템';
  document.getElementById('header-title').textContent =
    (settings.institutionName || '') + ' ' + (settings.systemTitle || '전자서명 시스템');
  document.getElementById('header-subtitle').textContent = settings.systemSubtitle || '';
}

function openSettings() {
  document.getElementById('set-institution').value = settings.institutionName || '';
  document.getElementById('set-title').value = settings.systemTitle || '';
  document.getElementById('set-subtitle').value = settings.systemSubtitle || '';
  document.getElementById('set-positions').value = (settings.positionOptions || []).join(', ');
  document.getElementById('set-locations').value = (settings.locationPresets || []).join(', ');
  document.getElementById('set-times').value = (settings.timePresets || []).join(', ');
  document.getElementById('set-managers').value = (settings.managerPresets || []).join(', ');
  openModal('modal-settings');
}

async function saveSettings() {
  const newSettings = {
    institutionName: document.getElementById('set-institution').value.trim(),
    systemTitle: document.getElementById('set-title').value.trim(),
    systemSubtitle: document.getElementById('set-subtitle').value.trim(),
    positionOptions: csvToArr(document.getElementById('set-positions').value),
    locationPresets: csvToArr(document.getElementById('set-locations').value),
    timePresets: csvToArr(document.getElementById('set-times').value),
    managerPresets: csvToArr(document.getElementById('set-managers').value),
  };
  await fetch('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newSettings) });
  settings = { ...settings, ...newSettings };
  applySettings();
  closeModal('modal-settings');
  showToast('설정이 저장되었습니다.');
}

// ── 대시보드 ──
async function loadDashboard() {
  const res = await fetch('/api/ledgers');
  const ledgers = await res.json();

  const today = new Date().toISOString().slice(0,10);
  let totalSigs = 0, todaySigs = 0;
  ledgers.forEach(l => {
    totalSigs += l.signCount;
    if (l.date === today) todaySigs += l.signCount;
  });

  document.getElementById('stat-total').textContent = ledgers.length;
  document.getElementById('stat-sigs').textContent = totalSigs;
  document.getElementById('stat-today').textContent = todaySigs;
  document.getElementById('ledger-count').textContent = `총 ${ledgers.length}개`;

  const list = document.getElementById('ledger-list');
  if (ledgers.length === 0) {
    list.innerHTML = '<div class="empty-state">대장이 없습니다. 신규 장부를 개설해 주세요.</div>';
    return;
  }
  list.innerHTML = ledgers.map(l => renderCard(l)).join('');
}

function renderCard(l) {
  const typeLabel = l.type === 'receipt' ? '상품수령확인대장' : '연수등록부';
  const typeBadge = l.type === 'receipt' ? 'badge-receipt' : 'badge-training';
  return `
  <div class="ledger-card">
    <div class="card-top">
      <span class="card-date">${l.date}</span>
      <span class="card-sign-count">👥 서명 완료 ${l.signCount}명</span>
    </div>
    <span class="card-type-badge ${typeBadge}">${typeLabel}</span>
    <div class="card-title">${escHtml(l.title)}</div>
    <div class="card-desc">${escHtml(l.description || '')}</div>
    <hr class="card-divider">
    <div class="card-meta">
      <span>🕐 ${l.timeRange || '-'}</span>
      <span>📍 ${l.location || '-'}</span>
      <span>👤 담당: ${l.manager || '-'}</span>
    </div>
    <div class="card-actions">
      <div class="card-actions-left">
        <button class="btn btn-sm btn-outline" onclick="openMockSign('${l.id}')">📝 모의 서명테스트</button>
      </div>
      <div class="card-actions-right">
        <button class="btn btn-sm btn-outline" onclick="openQR('${l.id}', '${escHtml(l.title)}')">QR코드</button>
        <button class="btn btn-sm btn-primary" onclick="openDetail('${l.id}')">🖨️ 대장 인쇄</button>
        <button class="btn btn-sm btn-danger" onclick="deleteLedger('${l.id}', '${escHtml(l.title)}')">🗑️</button>
      </div>
    </div>
  </div>`;
}

// ── 신규 개설 ──
function openCreateModal() {
  document.querySelector('input[name="ledger-type"][value="training"]').checked = true;
  document.getElementById('input-title').value = '';
  document.getElementById('input-description').value = '';
  document.getElementById('input-date').value = new Date().toISOString().slice(0,10);
  document.getElementById('input-time').value = '';
  document.getElementById('input-location').value = '';
  document.getElementById('input-manager').value = '';
  document.getElementById('input-amount').value = '';
  document.getElementById('input-notes').value = '';
  onTypeChange();
  renderCreatePresets();
  openModal('modal-create');
}

function onTypeChange() {
  const type = document.querySelector('input[name="ledger-type"]:checked').value;
  document.getElementById('label-title').textContent = type === 'receipt' ? '대장 명칭 / 수령 물품' : '연수명';
  document.getElementById('input-title').placeholder = type === 'receipt'
    ? '예) 2026학년도 교직원 명절 격려 선물 수령 대장'
    : '예) 2026학년도 1학기 교직원 연수';
  document.getElementById('amount-group').style.display = type === 'receipt' ? '' : 'none';

  // 유형 카드 스타일
  ['training','receipt'].forEach(t => {
    document.getElementById(`type-${t}`).style.background = type === t ? '#f5f3ff' : '';
  });
}

function renderCreatePresets() {
  renderChips('time-presets', settings.timePresets || [], v => document.getElementById('input-time').value = v);
  renderChips('location-presets', settings.locationPresets || [], v => document.getElementById('input-location').value = v);
  renderChips('manager-presets', settings.managerPresets || [], v => document.getElementById('input-manager').value = v);

  // 연수명 예시 칩
  const titleChips = [
    '2026학년도 1학기 교직원 연수',
    '전학공 AI 역량강화 연수',
    '교원 자율 연수',
    '신규교사 직무 연수',
    '학교폭력예방교육',
  ];
  renderChips('title-presets', titleChips, v => document.getElementById('input-title').value = v);
}

async function createLedger() {
  const title = document.getElementById('input-title').value.trim();
  if (!title) { showToast('대장 명칭을 입력해 주세요.', 'error'); return; }
  const date = document.getElementById('input-date').value;
  const timeRange = document.getElementById('input-time').value.trim();
  if (!timeRange) { showToast('시간을 입력해 주세요.', 'error'); return; }

  const body = {
    type: document.querySelector('input[name="ledger-type"]:checked').value,
    title,
    description: document.getElementById('input-description').value.trim(),
    date,
    timeRange,
    location: document.getElementById('input-location').value.trim(),
    manager: document.getElementById('input-manager').value.trim(),
    defaultAmount: document.getElementById('input-amount').value.trim(),
    notes: document.getElementById('input-notes').value.trim(),
  };

  const res = await fetch('/api/ledgers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const ledger = await res.json();
  closeModal('modal-create');
  await loadDashboard();
  showToast('장부가 개설되었습니다!');
  openQR(ledger.id, ledger.title);
}

// ── 삭제 ──
async function deleteLedger(id, title) {
  if (!confirm(`"${title}" 대장을 삭제하시겠습니까?\n서명 데이터도 모두 삭제됩니다.`)) return;
  await fetch(`/api/ledgers/${id}`, { method: 'DELETE' });
  await loadDashboard();
  showToast('삭제되었습니다.');
}

// ── 대장 상세 / 인쇄 ──
async function openDetail(id) {
  currentLedgerId = id;
  const res = await fetch(`/api/ledgers/${id}`);
  const ledger = await res.json();

  const typeLabel = ledger.type === 'receipt' ? '상품 수령 확인 대장' : '연수 등록부';
  document.getElementById('detail-type-label').textContent = typeLabel;
  document.getElementById('detail-title-label').textContent = ledger.title;

  const sigs = ledger.signatures || [];
  const showAmount = ledger.type === 'receipt';

  document.getElementById('detail-body').innerHTML = `
    <div class="detail-meta">
      <div class="detail-meta-item"><span class="detail-meta-label">연수명:</span><span class="detail-meta-value">${escHtml(ledger.title)}</span></div>
      <div class="detail-meta-item"><span class="detail-meta-label">일시:</span><span class="detail-meta-value">${ledger.date} ${ledger.timeRange}</span></div>
      <div class="detail-meta-item"><span class="detail-meta-label">장소:</span><span class="detail-meta-value">${ledger.location || '-'}</span></div>
      <div class="detail-meta-item"><span class="detail-meta-label">담당:</span><span class="detail-meta-value">${ledger.manager || '-'}</span></div>
    </div>
    <div class="total-count">총 수령 인원: <strong>${sigs.length}명</strong></div>
    <table class="sig-table">
      <thead>
        <tr>
          <th>번호</th><th>소속</th><th>직위</th><th>성명</th><th>등록시각</th>
          ${showAmount ? '<th>수령금액</th>' : ''}
          <th>서명</th><th>관리</th>
        </tr>
      </thead>
      <tbody>
        ${sigs.length === 0
          ? `<tr><td colspan="${showAmount ? 8 : 7}" style="padding:30px;color:#aaa">서명 등록자가 없습니다.</td></tr>`
          : sigs.map((s, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${escHtml(s.school || '')}</td>
            <td>${escHtml(s.position || '')}</td>
            <td><strong>${escHtml(s.name || '')}</strong></td>
            <td>${formatTime(s.signedAt)}</td>
            ${showAmount ? `<td>${escHtml(s.amount || '-')}</td>` : ''}
            <td>${s.signatureData ? `<img src="${s.signatureData}" alt="서명">` : '-'}</td>
            <td><button class="del-btn" onclick="deleteSig('${id}','${s.id}')">삭제</button></td>
          </tr>`).join('')}
      </tbody>
    </table>`;

  openModal('modal-detail');
}

async function deleteSig(ledgerId, sigId) {
  if (!confirm('이 서명을 삭제하시겠습니까?')) return;
  await fetch(`/api/ledgers/${ledgerId}/sign/${sigId}`, { method: 'DELETE' });
  await openDetail(ledgerId);
  await loadDashboard();
}

async function printLedger() {
  const res = await fetch(`/api/ledgers/${currentLedgerId}`);
  const ledger = await res.json();
  const sigs = ledger.signatures || [];
  const typeLabel = ledger.type === 'receipt' ? '상품 수령 확인 대장' : '연수 등록부';
  const showAmount = ledger.type === 'receipt';
  const institution = settings.institutionName || '';

  document.getElementById('print-area').innerHTML = `
    <div class="print-doc">
      <h1>${typeLabel}</h1>
      <div class="print-meta">
        <table>
          <tr><td>연수명:</td><td>${escHtml(ledger.title)}</td><td>일시:</td><td>${ledger.date} ${ledger.timeRange}</td></tr>
          <tr><td>장소:</td><td>${ledger.location || '-'}</td><td>담당자:</td><td>${ledger.manager || '-'}</td></tr>
          ${ledger.description ? `<tr><td>내용:</td><td colspan="3">${escHtml(ledger.description)}</td></tr>` : ''}
        </table>
      </div>
      <div class="total-count">총 수령 인원: <strong>${sigs.length}명</strong></div>
      <table class="print-table">
        <thead>
          <tr>
            <th>번호</th><th>소속</th><th>직위</th><th>성명</th><th>등록시각</th>
            ${showAmount ? '<th>수령금액</th>' : ''}
            <th>서명</th>
          </tr>
        </thead>
        <tbody>
          ${sigs.map((s, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${escHtml(s.school || '')}</td>
            <td>${escHtml(s.position || '')}</td>
            <td>${escHtml(s.name || '')}</td>
            <td>${formatTime(s.signedAt)}</td>
            ${showAmount ? `<td>${escHtml(s.amount || '')}</td>` : ''}
            <td>${s.signatureData ? `<img src="${s.signatureData}" alt="서명" style="max-height:36px">` : ''}</td>
          </tr>`).join('')}
        </tbody>
      </table>
      <div class="print-footer">
        <div>작성일자: ${new Date().toLocaleDateString('ko-KR')} &nbsp;&nbsp; 확인자: <span style="border-bottom:1px solid #000;display:inline-block;width:100px"></span> (서명)</div>
      </div>
      <div class="print-institution">${institution} 귀중</div>
    </div>`;

  document.getElementById('print-area').style.display = 'block';
  window.print();
  document.getElementById('print-area').style.display = 'none';
}

// ── CSV 내보내기 ──
async function exportCSV() {
  const res = await fetch(`/api/ledgers/${currentLedgerId}`);
  const ledger = await res.json();
  const sigs = ledger.signatures || [];
  const showAmount = ledger.type === 'receipt';

  const headers = ['번호', '소속', '직위', '성명', '등록시각', ...(showAmount ? ['수령금액'] : [])];
  const rows = sigs.map((s, i) => [
    i + 1, s.school || '', s.position || '', s.name || '', formatTime(s.signedAt),
    ...(showAmount ? [s.amount || ''] : [])
  ]);

  let csv = '﻿' + headers.join(',') + '\n';
  rows.forEach(r => { csv += r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(',') + '\n'; });

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${ledger.title}_${ledger.date}.csv`;
  a.click();
}

// ── QR 코드 ──
let currentQRLedgerId = null;

async function openQR(id, title) {
  currentQRLedgerId = id;
  document.getElementById('qr-title').textContent = title;

  // QR URL 결정 (클라우드 배포 시 현재 도메인 사용)
  let qrUrl;
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
    const ip = serverIPs[0] || location.hostname;
    const port = location.port || 3000;
    qrUrl = `http://${ip}:${port}/sign?id=${id}`;
  } else {
    qrUrl = `${location.protocol}//${location.host}/sign?id=${id}`;
  }
  document.getElementById('qr-url-display').textContent = qrUrl;

  const container = document.getElementById('qrcode-container');
  container.innerHTML = '';
  new QRCode(container, { text: qrUrl, width: 220, height: 220, correctLevel: QRCode.CorrectLevel.M });

  openModal('modal-qr');
}

function copyQrUrl() {
  const url = document.getElementById('qr-url-display').textContent;
  navigator.clipboard.writeText(url).then(() => showToast('링크가 복사되었습니다.'));
}

function goToDetail() {
  closeModal('modal-qr');
  openDetail(currentQRLedgerId);
}

// ── 모의 서명 테스트 ──
function openMockSign(id) {
  const ip = serverIPs[0] || location.hostname;
  const port = location.port || 3000;
  window.open(`http://${ip}:${port}/sign?id=${id}`, '_blank');
}

// ── 유틸 ──
function openModal(id) { document.getElementById(id).style.display = 'flex'; }
function closeModal(id) { document.getElementById(id).style.display = 'none'; }

function renderChips(containerId, items, onClick) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = items.map(v =>
    `<span class="chip" onclick="(${onClick.toString()})('${v.replace(/'/g,"\\'")}')">
      ${escHtml(v)}
    </span>`
  ).join('');
}

function csvToArr(str) {
  return str.split(',').map(s => s.trim()).filter(Boolean);
}

function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function formatTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}

function showToast(msg, type = 'success') {
  const el = document.createElement('div');
  el.style.cssText = `
    position:fixed;bottom:30px;right:30px;padding:12px 20px;
    background:${type === 'error' ? '#ef4444' : '#22c55e'};
    color:#fff;border-radius:10px;font-size:14px;font-weight:600;
    box-shadow:0 4px 16px rgba(0,0,0,.2);z-index:9999;
    animation:slideIn .3s ease;
  `;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

// 모달 외부 클릭 닫기
document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.style.display = 'none'; });
});

init();
