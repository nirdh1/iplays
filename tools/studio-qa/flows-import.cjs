// Import trainees from a list: Excel (with a name already on the roster), pasted text, phone contacts (.vcf),
// and a WhatsApp chat export as a parents' list (the coach types the child's name).
const { chromium } = require('playwright');
const path = require('path');
const { page, srv, pool } = require('./qa.cjs');
const q = (s, a) => pool.query(s, a).then((r) => r.rows);
const shots = process.env.QA_SHOTS || '';
const B = 'b0000000-0000-4000-8000-000000000001';
const fx = (f) => path.join(__dirname, 'fixtures', f);
let fails = 0;
const step = async (n, fn) => { try { await fn(); console.log('PASS', n); } catch (e) { fails++; console.log('FAIL', n, '-', e.message.split('\n')[0]); } };
const expect = (c, m) => { if (!c) throw new Error(m); };
const linked = (first) => q(`select p.first_name, p.last_name, p.birth_year, d.contact_name, d.contact_phone from coaching_player_links l join players p on p.id = l.player_id
  left join coaching_trainee_details d on d.business_id = l.business_id and d.player_id = l.player_id where l.business_id = $1 and p.first_name = $2`, [B, first]);
(async () => {
  const b = await chromium.launch();
  const c = await page(b, 'coach');
  const open = async () => {
    await c.goto('http://localhost:4201/#studio/coach/players'); await c.waitForTimeout(1800);
    await c.getByRole('button', { name: /ייבוא רשימה/ }).click(); await c.waitForTimeout(300);
    return c.getByRole('dialog', { name: 'ייבוא שחקנים מרשימה' });
  };
  await step('Excel: rows read, a name already on the roster is unticked, the rest are added with phone and year', async () => {
    const d = await open();
    await d.getByLabel('קובץ רשימה').setInputFiles(fx('trainees.xlsx')); await c.waitForTimeout(800);
    const t = await d.innerText();
    expect(t.includes('2 יתווספו') && t.includes('3 ברשימה'), 'counts: ' + t.slice(0, 300));
    expect(t.includes('כבר ברשימה שלך'), 'no duplicate tag');
    if (shots) await d.screenshot({ path: `${shots}/import-preview.png` });
    await d.getByRole('button', { name: 'הוספת 2 שחקנים' }).click(); await c.waitForTimeout(2000);
    const r = (await linked('איתי')).filter((x) => x.last_name === 'אברהם');
    expect(r.length === 1 && r[0].last_name === 'אברהם' && r[0].birth_year === 2013 && r[0].contact_phone === '050-1112233', 'itai: ' + JSON.stringify(r));
    expect((await linked('נועם')).length === 1, 'duplicate added');
    expect(await c.getByText('איתי אברהם').count() > 0, 'roster not refreshed');
  });
  await step('pasted text: one person per line', async () => {
    const d = await open();
    await d.getByRole('textbox').fill('גיל רון 053-1112222 2015\nשי טל'); await d.getByRole('button', { name: 'המשך' }).click(); await c.waitForTimeout(300);
    await d.getByRole('button', { name: 'הוספת 2 שחקנים' }).click(); await c.waitForTimeout(1500);
    const r = await linked('גיל');
    expect(r.length === 1 && r[0].birth_year === 2015 && r[0].contact_phone === '053-1112222', 'gil: ' + JSON.stringify(r));
    expect((await linked('שי')).length === 1, 'shai missing');
  });
  await step('phone contacts (.vcf)', async () => {
    const d = await open();
    await d.getByLabel('קובץ רשימה').setInputFiles(fx('contacts.vcf')); await c.waitForTimeout(500);
    await d.getByRole('button', { name: 'הוספת 2 שחקנים' }).click(); await c.waitForTimeout(1500);
    const r = await linked('תמר');
    expect(r.length === 1 && r[0].birth_year === 2014 && r[0].contact_phone === '054-7778899', 'tamar: ' + JSON.stringify(r));
    expect((await linked('עומר')).length === 1, 'omer missing');
  });
  await step('WhatsApp chat export as a parents list: senders become contacts, the coach types the child', async () => {
    const d = await open();
    await d.getByLabel('קובץ רשימה').setInputFiles(fx('whatsapp.txt')); await c.waitForTimeout(500);
    expect((await d.innerText()).includes('5 ברשימה') && !(await d.innerText()).includes('~'), 'senders (no ~ / emoji-only, phone row kept): ' + (await d.innerText()).slice(0, 200));
    await d.getByRole('radio', { name: 'רשימת הורים' }).click();
    expect((await d.innerText()).includes('0 יתווספו'), 'children names should be empty');
    const kids = d.getByLabel('שם פרטי של השחקן');
    await kids.nth(0).fill('ליה');
    await d.getByRole('button', { name: 'הוספת 1 שחקנים' }).click(); await c.waitForTimeout(1500);
    const r = await linked('ליה');
    expect(r.length === 1 && r[0].contact_name === 'שרית מזרחי' && r[0].last_name === 'מזרחי', 'lia: ' + JSON.stringify(r));
  });
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await b.close(); srv.close(); pool.end(); process.exit(fails ? 1 : 0);
})();
