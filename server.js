const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://localhost:27017/signsystem';

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ── MongoDB 스키마 ──
const signatureSchema = new mongoose.Schema({
  id: String,
  name: String,
  school: String,
  position: String,
  amount: String,
  signatureData: String,
  signedAt: { type: Date, default: Date.now },
});

const ledgerSchema = new mongoose.Schema({
  id: { type: String, default: () => uuidv4() },
  type: { type: String, default: 'training' },
  title: String,
  description: String,
  date: String,
  timeRange: String,
  location: String,
  manager: String,
  notes: String,
  defaultAmount: String,
  signatures: [signatureSchema],
  createdAt: { type: Date, default: Date.now },
});

const settingsSchema = new mongoose.Schema({
  key: { type: String, default: 'global' },
  institutionName: { type: String, default: '학교명을 설정해 주세요' },
  systemTitle: { type: String, default: '연수 & 상품수령 전자서명 시스템' },
  systemSubtitle: { type: String, default: '수기 대장 대신 편리한 모바일 QR서명과 실시간 인쇄 증빙 출력까지 하나로' },
  positionOptions: { type: [String], default: ['교장','교감','행정실장','부장교사','교사','교육실무사','주무관','학부모','학생','기타'] },
  locationPresets: { type: [String], default: ['교무실','행정실','시청각실','보건실','도서실'] },
  timePresets: { type: [String], default: ['09:00 ~ 17:00','13:00 ~ 16:30','15:30 ~ 16:30','하루 종일'] },
  managerPresets: { type: [String], default: ['교무기획부','정보복지부','교육과정지원부','행정팀'] },
});

const Ledger = mongoose.model('Ledger', ledgerSchema);
const Settings = mongoose.model('Settings', settingsSchema);

// ── DB 연결 ──
mongoose.connect(MONGO_URI)
  .then(() => console.log('✅ MongoDB 연결 완료'))
  .catch(err => {
    console.error('❌ MongoDB 연결 실패:', err.message);
    console.error('   MONGODB_URI를 확인해 주세요.');
  });

// ── 설정 API ──
app.get('/api/settings', async (req, res) => {
  try {
    let settings = await Settings.findOne({ key: 'global' });
    if (!settings) settings = await Settings.create({ key: 'global' });
    res.json(settings);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/settings', async (req, res) => {
  try {
    const settings = await Settings.findOneAndUpdate(
      { key: 'global' },
      { $set: req.body },
      { upsert: true, new: true }
    );
    res.json(settings);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── 대장 API ──
app.get('/api/ledgers', async (req, res) => {
  try {
    const ledgers = await Ledger.find().sort({ createdAt: -1 });
    res.json(ledgers.map(l => ({
      id: l.id,
      type: l.type,
      title: l.title,
      description: l.description,
      date: l.date,
      timeRange: l.timeRange,
      location: l.location,
      manager: l.manager,
      notes: l.notes,
      createdAt: l.createdAt,
      signCount: l.signatures.length,
    })));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/ledgers/:id', async (req, res) => {
  try {
    const ledger = await Ledger.findOne({ id: req.params.id });
    if (!ledger) return res.status(404).json({ error: '대장을 찾을 수 없습니다.' });
    res.json(ledger);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/ledgers', async (req, res) => {
  try {
    const ledger = await Ledger.create({
      id: uuidv4(),
      ...req.body,
      signatures: [],
    });
    res.json(ledger);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/ledgers/:id', async (req, res) => {
  try {
    const ledger = await Ledger.findOneAndUpdate({ id: req.params.id }, { $set: req.body }, { new: true });
    if (!ledger) return res.status(404).json({ error: '대장을 찾을 수 없습니다.' });
    res.json(ledger);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/ledgers/:id', async (req, res) => {
  try {
    await Ledger.deleteOne({ id: req.params.id });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── 서명 API ──
app.post('/api/ledgers/:id/sign', async (req, res) => {
  try {
    const ledger = await Ledger.findOne({ id: req.params.id });
    if (!ledger) return res.status(404).json({ error: '대장을 찾을 수 없습니다.' });
    const sig = { id: uuidv4(), ...req.body, signedAt: new Date() };
    ledger.signatures.push(sig);
    await ledger.save();
    res.json({ ok: true, sig });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/ledgers/:id/sign/:sigId', async (req, res) => {
  try {
    const ledger = await Ledger.findOne({ id: req.params.id });
    if (!ledger) return res.status(404).json({ error: '대장을 찾을 수 없습니다.' });
    ledger.signatures = ledger.signatures.filter(s => s.id !== req.params.sigId);
    await ledger.save();
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── 서버 IP 조회 ──
app.get('/api/server-info', (req, res) => {
  const { networkInterfaces } = require('os');
  const nets = networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  // Railway 등 클라우드 환경에서는 HOST 환경변수 사용
  const publicHost = process.env.RAILWAY_PUBLIC_DOMAIN || process.env.RENDER_EXTERNAL_HOSTNAME;
  res.json({ port: PORT, ips, publicHost });
});

// ── 서명 페이지 ──
app.get('/sign', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'sign.html'));
});

// ── SPA 폴백 ──
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🚀 서버 실행 중: http://0.0.0.0:${PORT}`);
  const { networkInterfaces } = require('os');
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`   네트워크: http://${net.address}:${PORT}`);
      }
    }
  }
});
