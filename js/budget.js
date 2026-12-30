import { sb, currentUserId, currentProfile, myBudgetAccess, setMyBudgetAccess, backToTiles, currentSchoolId, readScopedBySchool, writeWithSchool, printOrgName, printLogo, schoolBrand, officialFrame, OFFICIAL_CSS } from './core.js';

document.getElementById('back-to-tiles-13').addEventListener('click', backToTiles);

const STATUS_LABELS = { pending: 'بانتظار الاعتماد', confirmed: 'تم الصرف', rejected: 'مرفوض' };
const STATUS_BADGE = { pending: 'badge-gold', confirmed: 'badge-green', rejected: 'badge-danger' };
const DONUT_COLORS = ['#E8763A', '#1D8FA6', '#5B4B9A', '#1D3F73', '#2E8B4F', '#B3413A', '#93866F'];
const SEMESTERS = ['الفصل الدراسي الأول', 'الفصل الدراسي الثاني'];
const BENEFICIARY_ROLES = ['admin', 'deputy', 'teacher'];
// جهة الصرف بنموذج الفاتورة مكتوبة بـ"ال" التعريف ("السلفة")، بينما نوع الإيداع بجدول
// budget_revenues بدونها ("سلفة") - عشان يطابق شكل باقي الأنواع الرسمية بالتطبيق. هذا الربط.
const FUNDING_TO_REVENUE_TYPE = { 'السلفة': 'سلفة', 'مدور سابق': 'مدور سابق' };
// تسلسل أرقام البيانات: المقصف لحاله، وباقي الجهات (المدور/السلفة/أخرى) تسلسل واحد.
// الترتيب وسد الفراغات يصير بقاعدة البيانات (sql/budget_statement_compact.sql)
const seriesOf = source => source === 'المقصف' ? 'canteen' : source === 'السلفة' ? 'advance' : 'main';
const SERIES_ORDER = { canteen: 0, advance: 1, main: 2 };
const SERIES_LABEL = { canteen: 'تسلسل المقصف', advance: 'تسلسل السلفة', main: 'تسلسل المدور' };
const EXP_SOURCES = ['المقصف', 'مدور سابق', 'السلفة', 'أخرى'];
let expSourceFilter = 'all';
let editingExpense = null; // { id, statement_number, funding_source, funding_revenue_id, total }

let categoriesCache = [];
let barChartInstance = null;
let donutChartInstance = null;

// دفعات السلفة/المدور المفتوحة (id, revenue_type, description, amount, revenue_date, remaining) -
// تُجلب عبر دالة budget_open_funding_batches() (SECURITY DEFINER) عشان صاحب صلاحية "طلبات فقط"
// يقدر يشوف رصيدها ويختار منها بدون ما يحتاج صلاحية قراءة budget_revenues أو budget_expense_requests كاملة
let fundingBatchesCache = [];
// نسخة مفصّلة (مع الفواتير المرتبطة بكل دفعة) - للمدير/صاحب الصلاحية الكاملة بس، لعرض/طباعة تقرير الإقفال
let batchesDetailedCache = [];
// كل الإيداعات (لقائمة "كل الإيداعات المسجّلة" مع التعديل/الحذف)
let revenuesListCache = [];
// معرّف الإيداع الجاري تعديله حاليًا (null = وضع إضافة جديد)
let editingRevenueId = null;

function todayIso() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function fmtDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('ar-SA-u-ca-gregory', { day: 'numeric', month: 'numeric', year: 'numeric' });
}
function fmtAmount(n) {
  return Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ر.س';
}
function accessLevel() {
  if (currentProfile.role === 'admin') return 'full';
  if (myBudgetAccess === 'full') return 'full';
  if (isAssistant()) return 'request_only';
  return myBudgetAccess; // 'full' | 'request_only' | null
}
// المساعد الإداري: يرفع طلبات صرف لأي مستفيد ويطّلع على كل طلبات الصرف (دون اعتمادها)
const isAssistant = () => currentProfile.role === 'teacher' && currentProfile.staff_role === 'admin_assistant';
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export async function loadBudgetModule() {
  const isAdmin = currentProfile.role === 'admin';
  // نحدّث صلاحية الميزانية من قاعدة البيانات كل ما يفتح القسم - لو المدير منح الصلاحية بعد ما
  // الموظف سجّل دخوله بنفس الجلسة (myBudgetAccess تُقرأ مرة وحدة عند تسجيل الدخول بملف core.js)
  // كانت تفضل قديمة لحد ما يسجّل خروج ودخول من جديد، فيبقى الحقل يتثبّت على اسمه فقط بالخطأ
  if (!isAdmin) {
    const { data: budgetPerm } = await sb.from('budget_permissions').select('level').eq('profile_id', currentUserId).maybeSingle();
    setMyBudgetAccess(budgetPerm ? budgetPerm.level : null);
  }
  const level = accessLevel();
  const hasFull = level === 'full';
  // أي موظف (مدير/وكيل/معلم) يقدر يقدّم طلب صرف - باسمه هو فقط ما لم يكن عنده صلاحية فعلية من المدير
  const canPickAnyone = level === 'full' || level === 'request_only';

  document.getElementById('budget-perms-section').classList.toggle('hidden', !isAdmin);
  document.getElementById('budget-dashboard-section').classList.toggle('hidden', !hasFull);
  document.getElementById('budget-settings-extra').classList.toggle('hidden', !hasFull);
  document.getElementById('budget-expense-form-section').classList.remove('hidden');
  document.getElementById('budget-expenses-title').textContent = hasFull ? 'طلبات وحركات الصرف' : isAssistant() ? 'طلبات الصرف' : 'طلباتي';

  // من عنده صلاحية كاملة يشوف كل التبويبات؛ غيره (طلبات فقط أو بدون صلاحية) يشوف "طلبات الصرف" بس
  document.getElementById('bud-tab-overview').classList.toggle('hidden', !hasFull);
  document.getElementById('bud-tab-settings').classList.toggle('hidden', !hasFull);
  showBudTab(hasFull ? 'overview' : 'expenses');

  document.getElementById('budget-exp-date').value = todayIso();
  document.getElementById('budget-rev-date') && (document.getElementById('budget-rev-date').value = todayIso());

  resetExpenseForm();

  await loadCategories();
  await loadBeneficiaries(canPickAnyone);
  await loadFundingBatches(); // أي صاحب صلاحية (كاملة أو طلبات فقط) يحتاجها لاختيار دفعة السلفة/المدور

  if (isAdmin) await loadPermsSection();
  if (hasFull) await loadShareSection();
  if (hasFull) await loadDashboard();
  if (hasFull) await loadBatchesLists();
  if (hasFull) await loadRevenuesList();
  await loadExpensesList(hasFull);
}

document.getElementById('budget-semester-filter').addEventListener('change', () => {
  if (accessLevel() === 'full') loadDashboard();
});

/* ---------- تبويبات القسم: لوحة عامة / طلبات الصرف / الإعدادات ---------- */
const BUD_TABS = ['overview', 'expenses', 'settings'];
function showBudTab(tab) {
  if (!BUD_TABS.includes(tab)) tab = 'overview';
  BUD_TABS.forEach(t => {
    document.getElementById(`bud-tab-${t}`).classList.toggle('active', t === tab);
    document.getElementById(`bud-panel-${t}`).classList.toggle('hidden', t !== tab);
  });
}
BUD_TABS.forEach(t => {
  document.getElementById(`bud-tab-${t}`).addEventListener('click', () => showBudTab(t));
});

/* ---------- قائمة الموظفين لحقل "يُصرف لـ" ---------- */
// صاحب صلاحية فعلية (كاملة أو طلبات فقط) يقدر يختار أي موظف. غيره (أي موظف عادي بدون صلاحية) يقدّم
// الطلب باسمه هو فقط - الحقل يتثبّت على اسمه ويصير غير قابل للتعديل (مطابقة لسياسة قاعدة البيانات).
async function loadBeneficiaries(canPickAnyone) {
  const sel = document.getElementById('budget-exp-beneficiary');
  if (!sel) return;
  if (!canPickAnyone) {
    const myName = currentProfile.full_name || '';
    sel.innerHTML = `<option value="${esc(myName)}">${esc(myName)}</option>`;
    sel.value = myName;
    sel.disabled = true;
    return;
  }
  sel.disabled = false;
  const { data } = await readScopedBySchool(scoped => {
    let q = sb.from('profiles').select('id, full_name').in('role', BENEFICIARY_ROLES).order('full_name');
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q;
  });
  const employees = data || [];
  sel.innerHTML = '<option value="">يُصرف لـ (اختر الموظف)...</option>' +
    employees.map(e => `<option value="${esc(e.full_name)}">${esc(e.full_name)}</option>`).join('');
}

/* ---------- بنود المصروفات (الاختيارية - للتصنيف/الرسم البياني) ---------- */
async function loadCategories() {
  const { data } = await readScopedBySchool(scoped => {
    let q = sb.from('budget_categories').select('id, name, cap_percentage').order('name');
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q;
  });
  categoriesCache = data || [];

  const expSelect = document.getElementById('budget-exp-category');
  expSelect.innerHTML = '<option value="">اختر البند...</option>' +
    categoriesCache.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');

  const listEl = document.getElementById('budget-categories-list');
  if (listEl) {
    listEl.innerHTML = '';
    categoriesCache.forEach(c => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 0; border-bottom:1px solid #ECEAE1; font-size:13px;';
      row.innerHTML = `<span style="flex:1;">${esc(c.name)}</span>
        <span style="display:flex; align-items:center; gap:4px; color:var(--slate);">
          <input type="number" class="cat-cap-input" data-id="${c.id}" min="0" max="100" step="0.5" value="${c.cap_percentage != null ? c.cap_percentage : ''}" placeholder="بلا سقف" style="width:78px; margin:0; padding:5px 6px; font-size:12px;" title="سقف الصرف (% من إجمالي الإيراد)" />
          <span style="font-size:11px;">%</span>
        </span>
        <button type="button" class="cat-delete-btn" data-id="${c.id}" title="حذف البند" style="border:none; background:none; color:var(--danger); cursor:pointer; font-size:14px; padding:2px 6px;">✕</button>`;
      row.querySelector('.cat-cap-input').addEventListener('change', async (e) => {
        const raw = e.currentTarget.value.trim();
        const val = raw === '' ? null : Math.max(0, Math.min(100, parseFloat(raw)));
        const { error } = await sb.from('budget_categories').update({ cap_percentage: val }).eq('id', c.id);
        if (error) {
          alert('تعذر حفظ السقف: ' + error.message);
          return;
        }
        await loadCategories();
        if (accessLevel() === 'full') await loadDashboard();
      });
      row.querySelector('.cat-delete-btn').addEventListener('click', async () => {
        if (!confirm(`هل أنت متأكد من حذف البند "${c.name}"؟ ستصبح الطلبات السابقة المرتبطة به بلا بند.`)) return;
        const { error } = await sb.from('budget_categories').delete().eq('id', c.id);
        if (error) {
          alert('تعذر حذف البند: ' + error.message);
          return;
        }
        await loadCategories();
        if (accessLevel() === 'full') await loadDashboard();
      });
      listEl.appendChild(row);
    });
  }
}

document.getElementById('budget-category-submit').addEventListener('click', async () => {
  const input = document.getElementById('budget-category-name');
  const capInput = document.getElementById('budget-category-cap');
  const name = input.value.trim();
  if (!name) return;
  const capRaw = capInput ? capInput.value.trim() : '';
  const cap_percentage = capRaw === '' ? null : Math.max(0, Math.min(100, parseFloat(capRaw)));
  const { error } = await writeWithSchool(extra => sb.from('budget_categories').insert({ name, cap_percentage, ...extra }));
  if (!error) {
    input.value = '';
    if (capInput) capInput.value = '';
  }
  await loadCategories();
});

/* ---------- صلاحيات القسم (المدير فقط) ---------- */
async function loadPermsSection() {
  const [{ data: employees }, { data: perms, error: permsError }] = await Promise.all([
    readScopedBySchool(scoped => {
      let q = sb.from('profiles').select('id, full_name').in('role', ['deputy', 'teacher']).order('full_name');
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
    readScopedBySchool(scoped => {
      let q = sb.from('budget_permissions').select('id, profile_id, level, profiles!budget_permissions_profile_id_fkey(full_name)');
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
  ]);
  if (permsError) console.error('budget_permissions fetch error:', permsError);

  const grantedIds = new Set((perms || []).map(p => p.profile_id));
  const empSelect = document.getElementById('budget-perm-employee');
  const available = (employees || []).filter(e => !grantedIds.has(e.id));
  empSelect.innerHTML = available.length
    ? available.map(e => `<option value="${e.id}">${esc(e.full_name)}</option>`).join('')
    : '<option value="">لا يوجد موظفون متاحون</option>';

  const list = document.getElementById('budget-perms-list');
  list.innerHTML = '';
  if (!perms || perms.length === 0) {
    list.innerHTML = '<div class="placeholder" style="padding:16px;"><p>لا توجد صلاحيات ممنوحة بعد (غير المدير)</p></div>';
    return;
  }
  perms.forEach(p => {
    const row = document.createElement('div');
    row.className = 'emp-row';
    const name = p.profiles ? p.profiles.full_name : '-';
    const initials = (name || '؟').trim().split(' ').slice(0, 2).map(w => w.charAt(0)).join('');
    row.innerHTML = `
      <div class="avatar-circle" style="background:var(--purple-light); color:var(--purple);">${esc(initials)}</div>
      <div class="info"><div class="name">${esc(name)}</div>
      <div class="title">${p.level === 'full' ? 'صلاحية كاملة (إيرادات + مصروفات + اعتماد)' : 'إضافة طلبات صرف فقط'}</div></div>
      <button class="logout-icon" data-id="${p.id}" title="إلغاء الصلاحية" style="color:var(--danger);">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>
      </button>`;
    row.querySelector('button').addEventListener('click', async (e) => {
      await sb.from('budget_permissions').delete().eq('id', e.currentTarget.dataset.id);
      await loadPermsSection();
    });
    list.appendChild(row);
  });
}

document.getElementById('budget-perm-submit').addEventListener('click', async () => {
  const errEl = document.getElementById('budget-perm-error');
  errEl.style.display = 'none';
  const profileId = document.getElementById('budget-perm-employee').value;
  if (!profileId) { errEl.textContent = 'اختر موظف أولًا'; errEl.style.display = 'block'; return; }
  const level = document.getElementById('budget-perm-level').value;

  const { error } = await writeWithSchool(extra => sb.from('budget_permissions').insert({ profile_id: profileId, level, granted_by: currentUserId, ...extra }));
  if (error) {
    errEl.textContent = error.message.includes('duplicate') ? 'لدى هذا الموظف صلاحية في القسم بالفعل — احذفها من القائمة أدناه إن أردت تغييرها' : 'حدث خطأ: ' + error.message;
    errEl.style.display = 'block';
    await loadPermsSection(); // نحدّث القائمة عشان تنعكس الحالة الفعلية بقاعدة البيانات
    return;
  }
  await loadPermsSection();
});

/* ---------- إضافة/تعديل إيراد ---------- */
// عكس FUNDING_TO_REVENUE_TYPE - لو غيّرنا نوع دفعة سلفة/مدور، نحدّث "جهة الصرف" بطلبات الصرف
// المرتبطة بها عشان تبقى متطابقة مع النوع الجديد
const REVENUE_TO_FUNDING_SOURCE = { 'سلفة': 'السلفة', 'مدور سابق': 'مدور سابق' };

function resetRevenueForm() {
  editingRevenueId = null;
  document.getElementById('budget-rev-desc').value = '';
  document.getElementById('budget-rev-amount').value = '';
  document.getElementById('budget-rev-notes').value = '';
  document.getElementById('budget-rev-type').value = 'مقصف';
  document.getElementById('budget-rev-date').value = todayIso();
  document.getElementById('budget-rev-semester').value = '';
  document.getElementById('budget-rev-submit').textContent = '+ إضافة الإيراد';
  document.getElementById('budget-rev-cancel-edit').style.display = 'none';
}

function fillRevenueFormForEdit(r) {
  editingRevenueId = r.id;
  document.getElementById('budget-rev-desc').value = r.description || '';
  document.getElementById('budget-rev-amount').value = r.amount;
  document.getElementById('budget-rev-type').value = r.revenue_type || 'مقصف';
  document.getElementById('budget-rev-date').value = r.revenue_date || todayIso();
  document.getElementById('budget-rev-semester').value = r.semester || '';
  document.getElementById('budget-rev-notes').value = r.notes || '';
  document.getElementById('budget-rev-submit').textContent = 'حفظ التعديل';
  document.getElementById('budget-rev-cancel-edit').style.display = 'inline-block';
  const errEl = document.getElementById('budget-rev-error');
  errEl.style.display = 'none';
  document.getElementById('budget-rev-desc').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

document.getElementById('budget-rev-cancel-edit').addEventListener('click', resetRevenueForm);

document.getElementById('budget-rev-submit').addEventListener('click', async () => {
  const errEl = document.getElementById('budget-rev-error');
  errEl.style.display = 'none';
  const desc = document.getElementById('budget-rev-desc').value.trim();
  const amount = parseFloat(document.getElementById('budget-rev-amount').value);
  const type = document.getElementById('budget-rev-type').value || 'مقصف';
  const date = document.getElementById('budget-rev-date').value || todayIso();
  const semester = document.getElementById('budget-rev-semester').value;
  const notes = document.getElementById('budget-rev-notes').value.trim();

  if (!desc) { errEl.textContent = 'اكتب وصف الإيراد'; errEl.style.display = 'block'; return; }
  if (!amount || amount <= 0) { errEl.textContent = 'أدخل مبلغ صحيح'; errEl.style.display = 'block'; return; }
  if (!semester) { errEl.textContent = 'اختر الفصل الدراسي'; errEl.style.display = 'block'; return; }

  const isEdit = !!editingRevenueId;
  let prevType = null;
  if (isEdit) {
    const original = revenuesListCache.find(r => r.id === editingRevenueId);
    prevType = original ? original.revenue_type : null;
    // لو الدفعة (سلفة/مدور) عليها صرف مرتبط فعلاً - نمنع تحويلها لمقصف، ونتأكد المبلغ الجديد يكفي المصروف
    const batch = batchesDetailedCache.find(b => b.id === editingRevenueId);
    const spent = batch ? batch.spent : 0;
    if (spent > 0.009) {
      if (type === 'مقصف') {
        errEl.textContent = `لا يمكن تحويلها إلى المقصف - يوجد عليها صرف مرتبط بقيمة ${fmtAmount(spent)}. احذف الفواتير المرتبطة بها أولًا إن أردت تغيير نوعها`;
        errEl.style.display = 'block';
        return;
      }
      if (amount < spent - 0.009) {
        errEl.textContent = `المبلغ الجديد (${fmtAmount(amount)}) أقل من المصروف منها فعليًا (${fmtAmount(spent)})`;
        errEl.style.display = 'block';
        return;
      }
    }
  }

  const payload = { description: desc, amount, revenue_type: type, revenue_date: date, semester, notes: notes || null };
  const { error } = isEdit
    ? await sb.from('budget_revenues').update(payload).eq('id', editingRevenueId)
    : await writeWithSchool(extra => sb.from('budget_revenues').insert({ ...payload, created_by: currentUserId, ...extra }));
  if (error) { errEl.textContent = 'تعذر الحفظ: ' + error.message; errEl.style.display = 'block'; return; }

  if (isEdit && prevType !== type && REVENUE_TO_FUNDING_SOURCE[type] && (prevType === 'سلفة' || prevType === 'مدور سابق')) {
    await sb.from('budget_expense_requests').update({ funding_source: REVENUE_TO_FUNDING_SOURCE[type] }).eq('funding_revenue_id', editingRevenueId);
  }

  resetRevenueForm();
  await loadFundingBatches();
  await loadBatchesLists();
  await loadRevenuesList();
  await loadDashboard();
  await loadExpensesList(true);
});

/* ---------- قائمة كل الإيداعات المسجّلة (تعديل/حذف) ---------- */
async function loadRevenuesList() {
  const listEl = document.getElementById('budget-revenues-list');
  if (!listEl) return;
  listEl.innerHTML = '<p style="font-size:12px; color:var(--slate);">جارٍ التحميل...</p>';

  const { data, error } = await readScopedBySchool(scoped => {
    let q = sb.from('budget_revenues')
      .select('id, description, amount, revenue_date, revenue_type, semester, notes')
      .order('revenue_date', { ascending: false });
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q;
  });
  if (error) { console.error('budget_revenues fetch error:', error); listEl.innerHTML = '<p style="font-size:12px; color:var(--danger);">تعذر تحميل الإيداعات</p>'; return; }
  revenuesListCache = data || [];

  if (revenuesListCache.length === 0) {
    listEl.innerHTML = '<p style="font-size:12px; color:var(--slate);">لا توجد إيداعات مسجّلة بعد</p>';
    return;
  }

  listEl.innerHTML = revenuesListCache.map(r => {
    const typeBadge = r.revenue_type === 'مقصف' ? 'badge-meadow' : (r.revenue_type === 'سلفة' ? 'badge-gold' : 'badge-green');
    return `<div class="form-card" data-rev-row="${r.id}" style="margin-bottom:6px; padding:10px 12px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
      <div>
        <span class="badge ${typeBadge}">${esc(r.revenue_type)}</span>
        <strong style="margin-inline-start:6px;">${esc(r.description)}</strong>
        <div style="font-size:11.5px; color:var(--slate); margin-top:4px;">${fmtDate(r.revenue_date)} — ${esc(r.semester || '-')} — ${fmtAmount(r.amount)}</div>
      </div>
      <div style="display:flex; gap:4px;">
        <button type="button" class="text-action-btn rev-edit-btn" data-id="${r.id}" style="width:auto; padding:5px 10px; font-size:12px;">✏️ تعديل</button>
        <button type="button" class="rev-delete-btn" data-id="${r.id}" title="حذف" style="border:none; background:none; color:var(--danger); cursor:pointer; font-size:14px; padding:2px 8px;">✕</button>
      </div>
    </div>`;
  }).join('');

  listEl.querySelectorAll('.rev-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const r = revenuesListCache.find(x => x.id === btn.dataset.id);
      if (r) fillRevenueFormForEdit(r);
    });
  });
  listEl.querySelectorAll('.rev-delete-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const r = revenuesListCache.find(x => x.id === btn.dataset.id);
      if (!r) return;
      const batch = batchesDetailedCache.find(b => b.id === r.id);
      if (batch && batch.spent > 0.009) {
        alert(`لا يمكن حذف هذا الإيداع - يوجد عليه صرف مرتبط بقيمة ${fmtAmount(batch.spent)}. احذف الفواتير المرتبطة به أولًا`);
        return;
      }
      if (!confirm(`هل أنت متأكد من حذف الإيداع "${r.description}" (${fmtAmount(r.amount)})؟ هذا الإجراء لا يمكن التراجع عنه.`)) return;
      const { error } = await sb.from('budget_revenues').delete().eq('id', r.id);
      if (error) {
        alert(error.message.includes('foreign key') || error.message.includes('violates')
          ? 'لا يمكن حذف هذا الإيداع - توجد فواتير صرف مرتبطة به'
          : 'تعذر الحذف: ' + error.message);
        return;
      }
      if (editingRevenueId === r.id) resetRevenueForm();
      await loadFundingBatches();
      await loadBatchesLists();
      await loadRevenuesList();
      await loadDashboard();
      await loadExpensesList(true);
    });
  });
}

/* ---------- جهة الصرف: إظهار حقل "أخرى"، أو قائمة الدفعات لو سلفة/مدور سابق ---------- */
document.getElementById('budget-exp-source').addEventListener('change', (e) => {
  const val = e.target.value;
  document.getElementById('budget-exp-source-other').style.display = val === 'أخرى' ? 'block' : 'none';
  const batchRow = document.getElementById('budget-exp-source-batch-row');
  if (FUNDING_TO_REVENUE_TYPE[val]) {
    batchRow.style.display = 'grid';
    populateSourceBatchSelect(FUNDING_TO_REVENUE_TYPE[val]);
  } else {
    batchRow.style.display = 'none';
  }
  updateStatementHint();
});

// يوضح رقم البيان اللي بياخذه الطلب (أو التسلسل اللي بينتقل له وقت التعديل)
async function updateStatementHint() {
  const hint = document.getElementById('budget-exp-stmt-hint');
  const source = document.getElementById('budget-exp-source').value;
  if (!source) { hint.innerHTML = ''; return; }
  const series = seriesOf(source);
  if (editingExpense && seriesOf(editingExpense.funding_source) === series) {
    hint.innerHTML = `${SERIES_LABEL[series]} — يمكنك تغيير الرقم من الخانة`;
    return;
  }
  const { data } = await readScopedBySchool(scoped => {
    let q = sb.from('budget_expense_requests').select('statement_number, funding_source');
    if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
    return q;
  });
  if (document.getElementById('budget-exp-source').value !== source) return;
  const nums = (data || []).filter(r => seriesOf(r.funding_source) === series).map(r => Number(r.statement_number) || 0);
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  hint.innerHTML = editingExpense
    ? `بينتقل إلى ${SERIES_LABEL[series]} ويصير رقمه <b>${next}</b>`
    : `رقم البيان المتوقع: <b>${next}</b> (${SERIES_LABEL[series]})`;
}

/* ---------- دفعات السلفة/المدور المفتوحة (لاختيارها عند الصرف) ---------- */
async function loadFundingBatches() {
  const { data, error } = await sb.rpc('budget_open_funding_batches');
  if (error) { console.error('budget_open_funding_batches error:', error); fundingBatchesCache = []; return; }
  fundingBatchesCache = data || [];
}

function populateSourceBatchSelect(revenueType) {
  const sel = document.getElementById('budget-exp-source-batch');
  const prevVal = sel.value;
  const own = b => (editingExpense && editingExpense.funding_revenue_id === b.id ? editingExpense.total : 0);
  const open = fundingBatchesCache.filter(b => b.revenue_type === revenueType && Number(b.remaining) + own(b) > 0.009);
  if (open.length === 0) {
    sel.innerHTML = `<option value="">لا توجد دفعات ${esc(revenueType)} مفتوحة حاليًا</option>`;
    return;
  }
  sel.innerHTML = '<option value="">اختر الدفعة...</option>' +
    open.map(b => `<option value="${b.id}">${esc(b.description)} — متبقي ${fmtAmount(Number(b.remaining) + own(b))} (${fmtDate(b.revenue_date)})</option>`).join('');
  if (prevVal && open.some(b => b.id === prevVal)) sel.value = prevVal;
}

/* ---------- سطور الفواتير (فاتورة أو أكثر لكل طلب صرف) ---------- */
function addExpenseItemRow() {
  const wrap = document.getElementById('budget-exp-items');
  const row = document.createElement('div');
  row.className = 'budget-item-row';
  row.style.cssText = 'display:flex; flex-wrap:wrap; gap:8px; align-items:center; background:var(--white); border:1px solid #ECEAE1; border-radius:10px; padding:10px; margin-bottom:8px;';
  row.innerHTML = `
    <input type="text" class="item-invoice-number" placeholder="رقم الفاتورة" style="flex:1 1 110px; min-width:100px;" />
    <input type="date" class="item-invoice-date" style="flex:1 1 130px; min-width:120px;" />
    <input type="text" class="item-source" placeholder="مصدرها" style="flex:1 1 120px; min-width:110px;" />
    <input type="text" class="item-description" placeholder="البيان" style="flex:2 1 160px; min-width:140px;" />
    <input type="number" class="item-amount" placeholder="المبلغ" style="flex:1 1 100px; min-width:90px;" />
    <button type="button" class="item-remove" title="حذف الفاتورة" style="flex:0 0 auto; width:30px; height:30px; border-radius:50%; border:none; background:var(--danger-light); color:var(--danger); font-size:14px; cursor:pointer;">✕</button>
  `;
  row.querySelector('.item-amount').addEventListener('input', recalcExpenseTotal);
  row.querySelector('.item-remove').addEventListener('click', () => {
    row.remove();
    recalcExpenseTotal();
  });
  wrap.appendChild(row);
}

function recalcExpenseTotal() {
  const rows = document.querySelectorAll('#budget-exp-items .budget-item-row');
  let total = 0;
  rows.forEach(r => { total += parseFloat(r.querySelector('.item-amount').value) || 0; });
  document.getElementById('budget-exp-total').textContent = fmtAmount(total);
}

function collectExpenseItems() {
  const rows = document.querySelectorAll('#budget-exp-items .budget-item-row');
  const items = [];
  rows.forEach((r, i) => {
    const amount = parseFloat(r.querySelector('.item-amount').value);
    const description = r.querySelector('.item-description').value.trim();
    if (!amount && !description) return; // صف فارغ بالكامل - تجاهله
    items.push({
      invoice_number: r.querySelector('.item-invoice-number').value.trim() || null,
      invoice_date: r.querySelector('.item-invoice-date').value || null,
      source: r.querySelector('.item-source').value.trim() || null,
      description,
      amount,
      sort_order: i,
    });
  });
  return items;
}

function resetExpenseForm() {
  document.getElementById('budget-exp-category').value = '';
  document.getElementById('budget-exp-source').value = '';
  document.getElementById('budget-exp-source-other').value = '';
  document.getElementById('budget-exp-source-other').style.display = 'none';
  document.getElementById('budget-exp-source-batch-row').style.display = 'none';
  document.getElementById('budget-exp-source-batch').innerHTML = '<option value="">اختر الدفعة...</option>';
  document.getElementById('budget-exp-beneficiary').value = '';
  document.getElementById('budget-exp-semester').value = '';
  document.getElementById('budget-exp-date').value = todayIso();
  document.getElementById('budget-exp-items').innerHTML = '';
  addExpenseItemRow();
  recalcExpenseTotal();
  setExpenseEditMode(null);
}

function setExpenseEditMode(r) {
  editingExpense = r;
  document.getElementById('budget-exp-form-title').textContent = r ? `تعديل بيان الصرف رقم ${r.statement_number}` : 'تقديم طلب صرف (بيان صرف)';
  document.getElementById('budget-exp-submit').textContent = r ? 'حفظ التعديل' : 'حفظ وإرسال للاعتماد';
  document.getElementById('budget-exp-cancel-edit').style.display = r ? '' : 'none';
  document.getElementById('budget-exp-stmt-edit').style.display = r ? 'flex' : 'none';
  document.getElementById('budget-exp-stmt').value = r ? r.statement_number : '';
  document.getElementById('budget-expense-form-section').classList.toggle('budget-editing', !!r);
  document.getElementById('budget-exp-stmt-hint').innerHTML = '';
  document.getElementById('budget-exp-error').style.display = 'none';
}

// تعبئة النموذج ببيانات طلب (بانتظار الاعتماد) عشان يتعدّل
function startEditExpense(r, items, total) {
  const section = document.getElementById('budget-expense-form-section');
  section.classList.remove('hidden');
  setExpenseEditMode({ id: r.id, statement_number: r.statement_number, funding_source: r.funding_source, funding_revenue_id: r.funding_revenue_id || null, total });
  document.getElementById('budget-exp-category').value = r.category_id || '';
  const benSel = document.getElementById('budget-exp-beneficiary');
  if (r.beneficiary_name && ![...benSel.options].some(o => o.value === r.beneficiary_name)) {
    benSel.insertAdjacentHTML('beforeend', `<option value="${esc(r.beneficiary_name)}">${esc(r.beneficiary_name)}</option>`);
  }
  benSel.value = r.beneficiary_name || '';
  const srcSel = document.getElementById('budget-exp-source');
  srcSel.value = r.funding_source || '';
  document.getElementById('budget-exp-source-other').value = r.funding_source_other || '';
  document.getElementById('budget-exp-source-other').style.display = r.funding_source === 'أخرى' ? 'block' : 'none';
  const batchRow = document.getElementById('budget-exp-source-batch-row');
  if (FUNDING_TO_REVENUE_TYPE[r.funding_source]) {
    batchRow.style.display = 'grid';
    populateSourceBatchSelect(FUNDING_TO_REVENUE_TYPE[r.funding_source]);
    document.getElementById('budget-exp-source-batch').value = r.funding_revenue_id || '';
  } else batchRow.style.display = 'none';
  document.getElementById('budget-exp-semester').value = r.semester || '';
  document.getElementById('budget-exp-date').value = r.request_date || todayIso();
  const wrap = document.getElementById('budget-exp-items');
  wrap.innerHTML = '';
  (items.length ? items : [{}]).forEach(it => {
    addExpenseItemRow();
    const row = wrap.lastElementChild;
    row.querySelector('.item-invoice-number').value = it.invoice_number || '';
    row.querySelector('.item-invoice-date').value = it.invoice_date || '';
    row.querySelector('.item-source').value = it.source || '';
    row.querySelector('.item-description').value = it.description || '';
    row.querySelector('.item-amount').value = it.amount != null ? it.amount : '';
  });
  recalcExpenseTotal();
  updateStatementHint();
  section.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

document.getElementById('budget-exp-cancel-edit').addEventListener('click', () => resetExpenseForm());

document.getElementById('budget-exp-add-item').addEventListener('click', addExpenseItemRow);

/* ---------- تقديم طلب صرف (بيان صرف) ---------- */
document.getElementById('budget-exp-submit').addEventListener('click', async () => {
  const errEl = document.getElementById('budget-exp-error');
  errEl.style.display = 'none';

  const categoryId = document.getElementById('budget-exp-category').value || null;
  const beneficiary = document.getElementById('budget-exp-beneficiary').value;
  const source = document.getElementById('budget-exp-source').value;
  const sourceOther = document.getElementById('budget-exp-source-other').value.trim();
  const sourceBatchId = document.getElementById('budget-exp-source-batch').value || null;
  const semester = document.getElementById('budget-exp-semester').value;
  const date = document.getElementById('budget-exp-date').value || todayIso();
  const items = collectExpenseItems();

  if (!categoryId) { errEl.textContent = 'اختر البند'; errEl.style.display = 'block'; return; }
  if (!beneficiary) { errEl.textContent = 'اختر الموظف (يُصرف لـ)'; errEl.style.display = 'block'; return; }
  if (!source) { errEl.textContent = 'اختر جهة الصرف'; errEl.style.display = 'block'; return; }
  if (source === 'أخرى' && !sourceOther) { errEl.textContent = 'اكتب جهة الصرف'; errEl.style.display = 'block'; return; }
  if (FUNDING_TO_REVENUE_TYPE[source] && !sourceBatchId) { errEl.textContent = 'اختر الدفعة التي تصرف منها'; errEl.style.display = 'block'; return; }
  if (!semester) { errEl.textContent = 'اختر الفصل الدراسي'; errEl.style.display = 'block'; return; }
  if (items.length === 0) { errEl.textContent = 'أضف فاتورة واحدة على الأقل'; errEl.style.display = 'block'; return; }
  for (const it of items) {
    if (!it.description) { errEl.textContent = 'اكتب البيان لكل فاتورة'; errEl.style.display = 'block'; return; }
    if (!it.amount || it.amount <= 0) { errEl.textContent = 'أدخل مبلغ صحيح لكل فاتورة'; errEl.style.display = 'block'; return; }
  }

  // تجاوز المتبقي من دفعة السلفة/المدور: مسموح بعد التأكيد - يُحتسب المتبقي بالسالب وتُقفل الدفعة
  // (مثلًا بقي ريال واحد ولا توجد فاتورة بهذا المبلغ). نعيد تحميل الأرصدة لنتحقق من أحدث رقم
  if (sourceBatchId) {
    await loadFundingBatches();
    const batch = fundingBatchesCache.find(b => b.id === sourceBatchId);
    const total = items.reduce((s, it) => s + it.amount, 0);
    const ownBack = editingExpense && editingExpense.funding_revenue_id === sourceBatchId ? editingExpense.total : 0;
    if (!batch) {
      errEl.textContent = 'تعذر التحقق من رصيد الدفعة - حدّث الصفحة وحاول مرة أخرى';
      errEl.style.display = 'block';
      populateSourceBatchSelect(FUNDING_TO_REVENUE_TYPE[source]);
      return;
    }
    const avail = Number(batch.remaining) + ownBack;
    if (avail < total - 0.009) {
      const kind = batch.revenue_type === 'سلفة' ? 'السلفة' : 'المدور';
      const after = avail - total;
      const ok = confirm(
        `المبلغ الإجمالي (${fmtAmount(total)}) يتجاوز المتبقي من ${kind} «${batch.description}» (${fmtAmount(avail)}) بمقدار ${fmtAmount(-after)}.\n\n`
        + `عند المتابعة:\n• سيُحتسب المتبقي بالسالب: ${fmtAmount(after)}\n• ${batch.revenue_type === 'سلفة' ? 'ستُقفل السلفة ولن تظهر' : 'سيُقفل المدور ولن يظهر'} ضمن الدفعات المفتوحة\n\nهل تريد المتابعة؟`);
      if (!ok) return;
    }
  }

  if (editingExpense) {
    const ed = editingExpense;
    const fields = {
      category_id: categoryId,
      beneficiary_name: beneficiary,
      funding_source: source,
      funding_source_other: source === 'أخرى' ? sourceOther : null,
      funding_revenue_id: FUNDING_TO_REVENUE_TYPE[source] ? sourceBatchId : null,
      semester: semester || null,
      request_date: date,
    };
    // الرقم: لو بقى بنفس التسلسل ناخذ اللي بالخانة، ولو تغيّر التسلسل يتعيّن تلقائيًا بالتسلسل الجديد
    const typed = parseInt(document.getElementById('budget-exp-stmt').value, 10);
    const sameSeries = seriesOf(source) === seriesOf(ed.funding_source);
    if (sameSeries) {
      if (!typed || typed < 1) { errEl.textContent = 'اكتب رقم البيان (رقم موجب)'; errEl.style.display = 'block'; return; }
      if (typed !== Number(ed.statement_number)) fields.statement_number = typed;
    }
    const { error: upErr } = await sb.from('budget_expense_requests').update(fields).eq('id', ed.id).eq('status', 'pending');
    if (upErr) {
      const msg = /مستخدم|duplicate|unique/i.test(upErr.message) ? `رقم البيان ${typed} مستخدم في ${SERIES_LABEL[seriesOf(source)]}` : 'تعذر الحفظ: ' + upErr.message;
      errEl.textContent = msg; errEl.style.display = 'block'; return;
    }
    const { error: delErr } = await sb.from('budget_expense_items').delete().eq('request_id', ed.id);
    if (delErr) { errEl.textContent = 'تعذر تحديث الفواتير: ' + delErr.message; errEl.style.display = 'block'; return; }
    const { error: insErr } = await sb.from('budget_expense_items').insert(items.map(it => ({ ...it, request_id: ed.id })));
    if (insErr) { errEl.textContent = 'تعذر حفظ الفواتير: ' + insErr.message; errEl.style.display = 'block'; return; }
    resetExpenseForm();
    await loadFundingBatches();
    if (accessLevel() === 'full') { await loadBatchesLists(); await loadDashboard(); }
    await loadExpensesList(accessLevel() === 'full');
    return;
  }

  const { data: inserted, error } = await writeWithSchool(extra => sb.from('budget_expense_requests').insert({
    category_id: categoryId,
    beneficiary_name: beneficiary,
    funding_source: source,
    funding_source_other: source === 'أخرى' ? sourceOther : null,
    funding_revenue_id: sourceBatchId,
    semester: semester || null,
    request_date: date,
    requested_by: currentUserId,
    status: 'pending',
    ...extra,
  }).select().single());

  if (error) { errEl.textContent = 'تعذر الحفظ: ' + error.message; errEl.style.display = 'block'; return; }

  const requestId = inserted.id;
  const { error: itemsError } = await sb.from('budget_expense_items').insert(
    items.map(it => ({ ...it, request_id: requestId }))
  );
  if (itemsError) { errEl.textContent = 'تعذر حفظ الفواتير: ' + itemsError.message; errEl.style.display = 'block'; return; }

  if (sourceBatchId) {
    await loadFundingBatches();
    if (accessLevel() === 'full') { await loadBatchesLists(); await loadDashboard(); }
  }

  resetExpenseForm();
  const level = accessLevel();
  await loadBeneficiaries(level === 'full' || level === 'request_only');
  await loadExpensesList(level === 'full');
});

/* ---------- قائمة طلبات/حركات الصرف ---------- */
async function loadExpensesList(canManage) {
  const container = document.getElementById('budget-expenses-list');
  container.innerHTML = '<div class="placeholder" style="padding:20px;"><p>جارٍ التحميل...</p></div>';

  const { data, error } = await readScopedBySchool(scoped => {
    let query = sb.from('budget_expense_requests')
      .select(`id, statement_number, beneficiary_name, funding_source, funding_source_other,
        semester, request_date, status, requested_by, confirmed_by, confirmed_at, category_id, funding_revenue_id, school_id,
        budget_categories(name),
        requester:profiles!budget_expense_requests_requested_by_fkey(full_name),
        confirmer:profiles!budget_expense_requests_confirmed_by_fkey(full_name),
        budget_expense_items(id, invoice_number, invoice_date, source, description, amount, sort_order)`)
      .order('created_at', { ascending: false });
    if (!canManage && !isAssistant()) query = query.eq('requested_by', currentUserId);
    if (scoped && currentSchoolId) query = query.eq('school_id', currentSchoolId);
    return query;
  });
  if (error) console.error('budget_expense_requests fetch error:', error);
  const rows = data || [];
  renderPendingSummary(rows);

  if (rows.length === 0) {
    container.innerHTML = '<div class="placeholder" style="padding:20px;"><p>لا توجد طلبات صرف بعد</p></div>';
    return;
  }

  container.innerHTML = '';
  // شريط جهات الصرف (الكل/المقصف/المدور/السلفة/أخرى)
  const srcKey = r => (EXP_SOURCES.includes(r.funding_source) ? r.funding_source : 'أخرى');
  const counts = {}; rows.forEach(r => { counts[srcKey(r)] = (counts[srcKey(r)] || 0) + 1; });
  if (expSourceFilter !== 'all' && !counts[expSourceFilter]) expSourceFilter = 'all';
  const bar = document.createElement('div');
  bar.className = 'bud-src-bar';
  bar.innerHTML = [['all', 'الكل', rows.length], ...EXP_SOURCES.filter(k => counts[k]).map(k => [k, k, counts[k]])]
    .map(([k, l, n]) => `<button type="button" class="bud-src-chip${expSourceFilter === k ? ' on' : ''}" data-src="${esc(k)}">${esc(l)} <span>${n}</span></button>`).join('');
  bar.querySelectorAll('.bud-src-chip').forEach(b => b.addEventListener('click', () => { expSourceFilter = b.dataset.src; loadExpensesList(canManage); }));
  container.appendChild(bar);
  const shown = rows.filter(r => expSourceFilter === 'all' || srcKey(r) === expSourceFilter);
  // متسلسلة من 1 وطالع داخل كل جهة صرف (بالكل: المقصف أول ثم باقي الجهات)
  const ordered = shown.slice().sort((x, y) =>
    (SERIES_ORDER[seriesOf(x.funding_source)] - SERIES_ORDER[seriesOf(y.funding_source)])
    || (Number(x.statement_number) || 0) - (Number(y.statement_number) || 0));
  ordered.forEach(r => {
    const items = (r.budget_expense_items || []).slice().sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    const total = items.reduce((s, it) => s + Number(it.amount || 0), 0);
    const catName = r.budget_categories ? r.budget_categories.name : 'بدون بند';
    const reqName = r.requester ? r.requester.full_name : '-';

    const card = document.createElement('div');
    card.className = 'form-card';
    card.style.marginBottom = '10px';
    card.innerHTML = `
      <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:10px; flex-wrap:wrap;">
        <div style="min-width:0;">
          <div style="font-weight:700; font-size:14px; margin-bottom:4px;">
            بيان رقم ${r.statement_number}<span class="bud-series ${seriesOf(r.funding_source)}">${esc(r.funding_source === 'أخرى' ? (r.funding_source_other || 'أخرى') : (r.funding_source || ''))}</span> — ${esc(catName)}
            <span class="badge ${STATUS_BADGE[r.status]}">${STATUS_LABELS[r.status]}</span>
          </div>
          <div style="font-size:12.5px; color:var(--slate);">
            يُصرف لـ: ${esc(r.beneficiary_name)} — جهة الصرف: ${esc(r.funding_source === 'أخرى' ? (r.funding_source_other || 'أخرى') : r.funding_source)}
          </div>
          <div style="font-size:11.5px; color:var(--slate); margin-top:4px;">
            ${canManage || isAssistant() ? `مقدّم الطلب: ${esc(reqName)} — ` : ''}${fmtDate(r.request_date)} — ${items.length} فاتورة/فواتير${r.semester ? ` — ${esc(r.semester)}` : ''}
          </div>
        </div>
        <div style="text-align:left; flex-shrink:0;">
          <div style="font-weight:800; font-family:'Tajawal'; font-size:16px; color:var(--danger);">${fmtAmount(total)}</div>
        </div>
      </div>`;

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex; gap:8px; margin-top:12px; flex-wrap:wrap;';
    const printBtn = document.createElement('button');
    printBtn.className = 'btn-primary';
    printBtn.style.cssText = 'width:auto; padding:8px 16px; background:var(--meadow);';
    printBtn.textContent = 'طباعة السند';
    printBtn.addEventListener('click', () => printVoucher(r, items, total));
    actions.appendChild(printBtn);

    if (canManage && r.status === 'pending') {
      const confirmBtn = document.createElement('button');
      confirmBtn.className = 'btn-primary';
      confirmBtn.style.cssText = 'width:auto; padding:8px 16px; background:var(--green);';
      confirmBtn.textContent = 'تأكيد الصرف';
      confirmBtn.addEventListener('click', () => updateExpenseStatus(r.id, 'confirmed'));
      const rejectBtn = document.createElement('button');
      rejectBtn.className = 'btn-primary';
      rejectBtn.style.cssText = 'width:auto; padding:8px 16px; background:var(--danger);';
      rejectBtn.textContent = 'رفض';
      rejectBtn.addEventListener('click', () => updateExpenseStatus(r.id, 'rejected'));
      const editBtn = document.createElement('button');
      editBtn.className = 'btn-primary';
      editBtn.style.cssText = 'width:auto; padding:8px 16px; background:#fff; color:var(--ink); border:1px solid var(--border);';
      editBtn.textContent = 'تعديل';
      editBtn.addEventListener('click', () => startEditExpense(r, items, total));
      actions.appendChild(confirmBtn);
      actions.appendChild(rejectBtn);
      actions.appendChild(editBtn);
    }
    if (canManage) {
      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'btn-primary';
      deleteBtn.style.cssText = 'width:auto; padding:8px 16px; background:#fff; color:var(--danger); border:1px solid var(--danger);';
      deleteBtn.textContent = 'حذف';
      deleteBtn.addEventListener('click', async () => {
        if (!confirm(`هل أنت متأكد من حذف بيان الصرف رقم ${r.statement_number}؟ هذا الإجراء لا يمكن التراجع عنه.`)) return;
        const { error } = await sb.from('budget_expense_requests').delete().eq('id', r.id);
        if (error) { alert('تعذر الحذف: ' + error.message); return; }
        if (editingExpense && editingExpense.id === r.id) resetExpenseForm();
        await loadDashboard();
        await loadExpensesList(true);
      });
      actions.appendChild(deleteBtn);
    }
    card.appendChild(actions);
    container.appendChild(card);
  });
}

// عدّاد فوق القائمة: مجموع الطلبات اللي بانتظار الاعتماد لكل جهة صرف
function renderPendingSummary(rows) {
  const box = document.getElementById('budget-exp-pending-summary');
  if (!box) return;
  const ORDER = ['المقصف', 'مدور سابق', 'السلفة', 'أخرى'];
  const sums = {};
  rows.filter(r => r.status === 'pending').forEach(r => {
    const k = ORDER.includes(r.funding_source) ? r.funding_source : 'أخرى';
    const total = (r.budget_expense_items || []).reduce((s, it) => s + Number(it.amount || 0), 0);
    sums[k] = sums[k] || { n: 0, total: 0 };
    sums[k].n++; sums[k].total += total;
  });
  const keys = ORDER.filter(k => sums[k]);
  if (!keys.length) { box.innerHTML = ''; return; }
  const all = keys.reduce((s, k) => s + sums[k].total, 0);
  const cnt = keys.reduce((s, k) => s + sums[k].n, 0);
  const tone = { 'المقصف': 'canteen', 'مدور سابق': 'carry', 'السلفة': 'advance', 'أخرى': 'other' };
  box.innerHTML = `<div class="bud-pend">
    <div class="bud-pend-head"><b>بانتظار الاعتماد</b><span>${cnt} ${cnt === 1 ? 'طلب' : cnt === 2 ? 'طلبين' : cnt <= 10 ? 'طلبات' : 'طلب'} · الإجمالي <strong>${fmtAmount(all)}</strong></span></div>
    <div class="bud-pend-grid">${keys.map(k => `<div class="bud-pend-item ${tone[k]}" role="button" tabindex="0" data-src="${esc(k)}" title="عرض طلبات ${esc(k)}"><span class="bud-pend-label">${esc(k)}</span><span class="bud-pend-amt">${fmtAmount(sums[k].total)}</span><span class="bud-pend-n">${sums[k].n} ${sums[k].n === 1 ? 'طلب' : sums[k].n === 2 ? 'طلبين' : sums[k].n <= 10 ? 'طلبات' : 'طلب'}</span></div>`).join('')}</div>
  </div>`;
  box.querySelectorAll('.bud-pend-item').forEach(el => {
    const go = () => { expSourceFilter = el.dataset.src; loadExpensesList(accessLevel() === 'full'); };
    el.addEventListener('click', go);
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });
}

async function updateExpenseStatus(id, status) {
  if (status === 'rejected' && !confirm('هل أنت متأكد من رفض طلب الصرف هذا؟')) return;
  await sb.from('budget_expense_requests').update({
    status, confirmed_by: currentUserId, confirmed_at: new Date().toISOString(),
  }).eq('id', id);
  await loadDashboard();
  await loadExpensesList(true);
}

/* ---------- طباعة السند (بيان الصرف) ---------- */
// شعار الترويسة واسم المدرسة من هوية المدرسة (printLogo / printOrgName بملف core.js)
const VOUCHER_ORG_SUB = '';

function printVoucher(r, items, total) {
  const catName = r.budget_categories ? r.budget_categories.name : 'بدون بند';
  const sourceLabel = r.funding_source === 'أخرى' ? (r.funding_source_other || 'أخرى') : r.funding_source;

  const itemsRows = items.map((it, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${esc(it.invoice_number || '-')}</td>
      <td>${it.invoice_date ? fmtDate(it.invoice_date) : '-'}</td>
      <td>${esc(it.source || '-')}</td>
      <td class="desc">${esc(it.description)}</td>
      <td class="amt">${fmtAmount(it.amount)}</td>
    </tr>`).join('');

  const logoHtml = printLogo()
    ? `<img src="${printLogo()}" alt="الشعار" />`
    : '';

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>سند صرف رقم ${r.statement_number}</title>
<style>
  * { box-sizing: border-box; }
  @page { size: A4; margin: 12mm; }
  body { font-family: Calibri, 'Tahoma', 'Arial', sans-serif; padding: 10mm; margin: 0; color:#16233A; }
  .doc { width: 100%; max-width: 186mm; margin: 0 auto; border: 2px solid #16233A; border-radius: 6px; padding: 10mm 12mm; }

  .header { display:flex; align-items:center; justify-content:space-between; border-bottom: 2px solid #16233A; padding-bottom: 14px; margin-bottom: 18px; gap:10px; }
  .header .logo-side { width: 46mm; flex-shrink:0; display:flex; align-items:center; justify-content:flex-start; }
  .header .logo-side img { max-width: 44mm; max-height: 13mm; }
  .header .logo-side .logo-placeholder { width:40mm; height:13mm; border:1px dashed #999; border-radius:6px; display:flex; align-items:center; justify-content:center; font-size:10px; color:#999; }
  .header .titles { flex: 1; text-align:center; }
  .header .titles h1 { font-size: 19px; margin: 0 0 3px; color:#B3413A; }
  .header .titles .org { font-size: 13px; color:#444; margin: 0; }
  .header .titles .org-sub { font-size: 11px; color:#777; margin: 2px 0 0; }
  .header .num-side { width: 110px; flex-shrink:0; text-align:center; font-size: 12px; }
  .header .num-side .num-box { border:1px solid #16233A; border-radius:6px; padding:6px 10px; display:inline-block; text-align:center; }
  .header .num-side .num-box b { font-size: 16px; display:block; text-align:center; }

  table.meta { width:100%; border-collapse:collapse; margin-bottom:18px; }
  table.meta td { border:1px solid #ccc; padding:8px 10px; font-size:13px; }
  table.meta td.label { background:#f3f3f0; font-weight:bold; width:130px; }

  table.items { width:100%; border-collapse:collapse; margin-bottom: 6px; }
  table.items th, table.items td { border:1px solid #999; padding:7px 8px; font-size:12.5px; text-align:center; }
  table.items th { background:#16233A; color:#fff; font-weight:600; }
  table.items td.desc { text-align:right; }
  table.items td.amt { text-align:left; font-weight:600; }
  table.items tbody tr:nth-child(even) { background:#f7f7f2; }
  table.items tfoot td { font-weight:800; background:#eef1f6; font-size:13.5px; }

  .sign { display:flex; justify-content:space-between; margin-top:40px; gap:14px; }
  .sign > div { flex:1; text-align:center; font-size:12.5px; }
  .sign .box { margin-top:8px; border:1px solid #999; border-radius:6px; height:74px; display:flex; flex-direction:column; justify-content:space-between; padding:8px 10px; }
  .sign .box .name { color:#16233A; font-weight:700; font-size:13px; line-height:1.4; }
  .sign .box .line { border-top:1px dashed #aaa; padding-top:4px; font-size:10px; color:#999; }

  .footer-note { margin-top:22px; font-size:10.5px; color:#999; text-align:center; }

  @media print { body { padding: 0; } .doc { max-width: 100%; border-width: 1.5px; } }
</style>
</head>
<body>
  <div class="doc">
    <div class="header">
      <div class="logo-side">${logoHtml}</div>
      <div class="titles">
        <h1>سند صرف</h1>
        <p class="org">${esc(printOrgName())}</p>
        ${VOUCHER_ORG_SUB ? `<p class="org-sub">${esc(VOUCHER_ORG_SUB)}</p>` : ''}
      </div>
      <div class="num-side">
        <div class="num-box">رقم البيان<b>${r.statement_number}</b></div>
      </div>
    </div>

    <table class="meta">
      <tr><td class="label">البند</td><td>${esc(catName)}</td><td class="label">التاريخ</td><td>${fmtDate(r.request_date)}</td></tr>
      <tr><td class="label">يُصرف لـ</td><td>${esc(r.beneficiary_name)}</td><td class="label">جهة الصرف</td><td>${esc(sourceLabel)}</td></tr>
      <tr><td class="label">الفصل الدراسي</td><td colspan="3">${esc(r.semester || '-')}</td></tr>
    </table>

    <table class="items">
      <thead><tr><th style="width:32px;">م</th><th>رقم الفاتورة</th><th>تاريخ الفاتورة</th><th>مصدرها</th><th>البيان</th><th>المبلغ</th></tr></thead>
      <tbody>${itemsRows}</tbody>
      <tfoot><tr><td colspan="5">الإجمالي</td><td class="amt">${fmtAmount(total)}</td></tr></tfoot>
    </table>

    <div class="sign">
      <div>استلام المبلغ<div class="box"><div class="name">${esc(r.beneficiary_name)}</div><div class="line">التوقيع</div></div></div>
      <div>اعتماد المدير<div class="box"><div class="name">${esc(schoolBrand.principal || '')}</div><div class="line">التوقيع</div></div></div>
    </div>

    <div class="footer-note">تمت الطباعة من نظام إدارة المدرسة — ${fmtDate(todayIso())}</div>
  </div>
</body>
</html>`;

  const win = window.open('', '_blank');
  if (!win) { alert('يرجى السماح بفتح نافذة منبثقة للطباعة'); return; }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 300);
}

/* ---------- لوحة الإحصائيات والرسوم البيانية ---------- */
const STAT_ICON_STYLE = {
  revenue: { bg: 'var(--green-light)', fg: 'var(--green)', riyal: true },
  expense: { bg: 'var(--danger-light)', fg: 'var(--danger)', path: '<path d="M6 2h9l3 3v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3V2z"/><path d="M9 8h6M9 12h6M9 16h3"/>' },
  balance: { bg: 'var(--meadow-light)', fg: 'var(--meadow)', path: '<rect x="2" y="6" width="20" height="13" rx="2.5"/><path d="M2 10h20"/><circle cx="17" cy="13" r="1.6"/>' },
  category: { bg: 'var(--gold-light)', fg: 'var(--gold)', path: '<path d="M20.6 12.6L12.3 21a2 2 0 01-2.8 0l-7.5-7.5a2 2 0 010-2.8L10.3 2.4A2 2 0 0111.7 2H19a2 2 0 012 2v7.3a2 2 0 01-.4 1.3z"/><circle cx="15" cy="8" r="1.6"/>' },
  admin: { bg: 'var(--purple-light)', fg: 'var(--purple)', path: '<path d="M12 2l8 4v6c0 5-3.4 8.7-8 10-4.6-1.3-8-5-8-10V6l8-4z"/>' },
  carry: { bg: 'var(--teal-light)', fg: 'var(--teal)', path: '<path d="M3 12a9 9 0 019-9 9 9 0 016.36 2.64L21 8M21 3v5h-5M21 12a9 9 0 01-9 9 9 9 0 01-6.36-2.64L3 16m0 5v-5h5"/>' },
};
function statCard(label, value, color, sub, icon, compact) {
  const style = icon && STAT_ICON_STYLE[icon];
  const iconInner = style
    ? (style.riyal
        ? `<div class="riyal-icon" style="width:16px; height:16px;"></div>`
        : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${style.path}</svg>`)
    : '';
  const iconSvg = style
    ? `<div class="icon-chip" style="background:${style.bg}; color:${style.fg};">${iconInner}</div>`
    : '';
  return `<div class="stat-card${style ? ' bud-stat' : ''}${compact ? ' compact' : ''}">
    ${iconSvg}
    <div class="body">
      <div class="label">${label}</div>
      <div class="value" style="color:${color || 'var(--ink)'};">${value}</div>
      ${sub ? `<div style="font-size:11px; color:${color || 'var(--slate)'}; margin-top:4px; font-weight:600;">${sub}</div>` : ''}
    </div>
  </div>`;
}

async function loadDashboard() {
  const statsEl = document.getElementById('budget-stats');
  statsEl.innerHTML = '<div class="placeholder" style="padding:20px; grid-column:1/-1;"><p>جارٍ التحميل...</p></div>';

  const semesterFilter = document.getElementById('budget-semester-filter') ? document.getElementById('budget-semester-filter').value : '';

  const [{ data: revenues }, { data: requests }, { data: closures }] = await Promise.all([
    readScopedBySchool(scoped => {
      let q = sb.from('budget_revenues').select('amount, revenue_date, semester, revenue_type');
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
    readScopedBySchool(scoped => {
      let q = sb.from('budget_expense_requests')
        .select('request_date, status, semester, category_id, funding_source, budget_categories(name), budget_expense_items(amount)')
        .eq('status', 'confirmed');
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
    readScopedBySchool(scoped => {
      let q = sb.from('budget_semester_closures').select('semester, admin_share_amount, carryover_amount');
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
  ]);

  // لوحة العامة وتقسيم النسب تُحسب من دخل "المقصف" بس — السلفة والمدور لهما صناديقهما
  // المستقلة (أرصدة الجهات تحت)، ما ينخلطان بأرقام الإيراد/الرصيد الرئيسية
  let revList = (revenues || []).filter(r => (r.revenue_type || 'مقصف') === 'مقصف');
  let reqList = (requests || []).filter(r => r.funding_source === 'المقصف');
  let closureList = closures || [];
  if (semesterFilter) {
    revList = revList.filter(r => r.semester === semesterFilter);
    reqList = reqList.filter(r => r.semester === semesterFilter);
    closureList = closureList.filter(c => c.semester === semesterFilter);
  }

  // نبني قائمة "مصروفات" مسطّحة (كل فاتورة كسطر) من طلبات الصرف المعتمدة فقط
  const expList = [];
  reqList.forEach(r => {
    const catName = r.budget_categories ? r.budget_categories.name : 'غير مصنّف';
    (r.budget_expense_items || []).forEach(it => {
      expList.push({ amount: Number(it.amount || 0), expense_date: r.request_date, category_name: catName, category_id: r.category_id });
    });
  });

  const totalRevenue = revList.reduce((s, r) => s + Number(r.amount), 0);
  const totalExpense = expList.reduce((s, e) => s + e.amount, 0);
  const totalAdminShare = closureList.reduce((s, c) => s + Number(c.admin_share_amount || 0), 0);
  const totalCarryover = closureList.reduce((s, c) => s + Number(c.carryover_amount || 0), 0);
  const balance = totalRevenue - totalExpense - totalAdminShare - totalCarryover;

  const byCategory = new Map();
  expList.forEach(e => {
    byCategory.set(e.category_name, (byCategory.get(e.category_name) || 0) + e.amount);
  });
  let topCategory = '-', topAmount = 0;
  byCategory.forEach((amt, name) => { if (amt > topAmount) { topAmount = amt; topCategory = name; } });
  const topPct = totalExpense ? Math.round(topAmount / totalExpense * 100) : 0;

  statsEl.innerHTML =
    statCard('إجمالي الإيرادات', fmtAmount(totalRevenue), 'var(--green)', null, 'revenue', true) +
    statCard('إجمالي المصروفات (المعتمدة)', fmtAmount(totalExpense), 'var(--danger)', null, 'expense', true) +
    statCard('الرصيد الحالي', fmtAmount(balance), 'var(--meadow)', null, 'balance', true) +
    statCard('أكبر بند صرف', topCategory, 'var(--ink)', topAmount ? `${fmtAmount(topAmount)} (${topPct}%)` : null, 'category', true) +
    statCard('نصيب الإدارة (مخصوم)', fmtAmount(totalAdminShare), 'var(--purple)', null, 'admin', true) +
    statCard('المدوَّر (محتجز)', fmtAmount(totalCarryover), 'var(--teal)', null, 'carry', true);

  renderCategoryCaps(totalRevenue, expList);
  renderSourceStats(totalRevenue);

  await loadCharts(revList, expList, byCategory);
}

/* ---------- أرصدة الجهات: متبقي السلفة / متبقي المدور / رصيد المقصف ---------- */
// المتبقي هنا = مبلغ الدفعات ناقص المصروف المعتمد بس. الطلبات اللي بانتظار الاعتماد ما تنخصم من اللوحة،
// تطلع تحت الرقم كـ «محجوز» (وتبقى محسوبة وقت اختيار الدفعة بطلب صرف جديد عشان ما يصير تجاوز).
async function renderSourceStats(mqasafBalance) {
  const el = document.getElementById('budget-source-stats');
  if (!el) return;
  const [{ data: revs }, { data: reqs }] = await Promise.all([
    readScopedBySchool(scoped => {
      let q = sb.from('budget_revenues').select('id, amount, revenue_type').in('revenue_type', ['سلفة', 'مدور سابق']);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
    readScopedBySchool(scoped => {
      let q = sb.from('budget_expense_requests').select('status, funding_revenue_id, budget_expense_items(amount)').not('funding_revenue_id', 'is', null);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
  ]);
  const typeOf = new Map((revs || []).map(r => [r.id, r.revenue_type]));
  const sum = (type, status) => (reqs || []).filter(r => r.status === status && typeOf.get(r.funding_revenue_id) === type)
    .reduce((s, r) => s + (r.budget_expense_items || []).reduce((s2, it) => s2 + Number(it.amount || 0), 0), 0);
  const card = (type, label, color, icon) => {
    const total = (revs || []).filter(r => r.revenue_type === type).reduce((s, r) => s + Number(r.amount || 0), 0);
    const remaining = total - sum(type, 'confirmed');
    const held = sum(type, 'pending');
    const sub = held > 0.009 ? `منها ${fmtAmount(held)} محجوز لطلبات بانتظار الاعتماد` : `${openCount(type)} دفعة مفتوحة`;
    return statCard(label, fmtAmount(remaining), color, sub, icon);
  };
  const openCount = (type) => fundingBatchesCache.filter(b => b.revenue_type === type && Number(b.remaining) > 0.009).length;

  el.innerHTML =
    card('سلفة', 'متبقي السلفة', 'var(--gold)', 'admin') +
    card('مدور سابق', 'متبقي المدور', 'var(--teal)', 'carry') +
    statCard('رصيد المقصف', fmtAmount(mqasafBalance), 'var(--green)', 'إجمالي الوارد منه', 'revenue');
}

/* ---------- نصيب الإدارة + المدوَّر (تُحسب آخر كل فصل دراسي) ----------
   كل مدرسة لها صف إعدادات خاص فيها (school_id)، بدل صف واحد مشترك (id = 1) بين كل
   المدارس كما كان سابقًا. لو المدرسة ما عندها صف بعد (مدرسة جديدة)، نرجّع القيم
   الافتراضية بهدوء بدل ما نرمي خطأ. */
async function fetchShareSettings() {
  if (!currentSchoolId) {
    const { data } = await sb.from('budget_share_settings').select('admin_share_percentage, carryover_percentage').eq('id', 1).maybeSingle();
    return data;
  }
  const { data, error } = await sb.from('budget_share_settings').select('admin_share_percentage, carryover_percentage').eq('school_id', currentSchoolId).maybeSingle();
  if (error) {
    const fallback = await sb.from('budget_share_settings').select('admin_share_percentage, carryover_percentage').eq('id', 1).maybeSingle();
    return fallback.data;
  }
  return data;
}

async function loadShareSection() {
  const wrap = document.getElementById('budget-share-section');
  if (!wrap) return;

  const [settingsRows, { data: closures }] = await Promise.all([
    fetchShareSettings(),
    readScopedBySchool(scoped => {
      let q = sb.from('budget_semester_closures').select('*').order('closed_at', { ascending: false });
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
  ]);
  const settings = settingsRows || { admin_share_percentage: 10, carryover_percentage: 0 };
  const closureList = closures || [];

  const adminInput = document.getElementById('budget-share-admin-pct');
  const carryInput = document.getElementById('budget-share-carry-pct');
  if (adminInput) adminInput.value = settings.admin_share_percentage;
  if (carryInput) carryInput.value = settings.carryover_percentage;

  const semSelect = document.getElementById('budget-share-close-semester');
  if (semSelect && !semSelect.dataset.filled) {
    semSelect.innerHTML = '<option value="">اختر الفصل...</option>' + SEMESTERS.map(s => `<option value="${s}">${s}</option>`).join('');
    semSelect.dataset.filled = '1';
  }

  const listEl = document.getElementById('budget-share-closures-list');
  if (listEl) {
    if (closureList.length === 0) {
      listEl.innerHTML = '<p style="font-size:12px; color:var(--slate); margin:8px 0 0;">لا يوجد فصل مُقفل بعد</p>';
    } else {
      listEl.innerHTML = closureList.map(c => `
        <div style="display:flex; justify-content:space-between; align-items:center; font-size:12.5px; padding:8px 0; border-bottom:1px solid #ECEAE1;">
          <span style="font-weight:600;">${esc(c.semester)}</span>
          <span style="color:var(--slate);">الإيراد: ${fmtAmount(c.total_revenue)} — الإدارة: ${fmtAmount(c.admin_share_amount)} (${c.admin_share_percentage}%) — المدوَّر: ${fmtAmount(c.carryover_amount)} (${c.carryover_percentage}%)</span>
          <button type="button" class="text-action-btn budget-final-print" data-sem="${esc(c.semester)}" style="width:auto;">🖨 التقرير الختامي</button>
        </div>`).join('');
      listEl.querySelectorAll('.budget-final-print').forEach(b => b.addEventListener('click', () => printFinalReport(b.dataset.sem)));
    }
  }
}

document.getElementById('budget-share-settings-save') && document.getElementById('budget-share-settings-save').addEventListener('click', async () => {
  const errEl = document.getElementById('budget-share-error');
  errEl.style.display = 'none';
  const admin_share_percentage = parseFloat(document.getElementById('budget-share-admin-pct').value);
  const carryover_percentage = parseFloat(document.getElementById('budget-share-carry-pct').value);
  if (isNaN(admin_share_percentage) || isNaN(carryover_percentage)) {
    errEl.textContent = 'أدخل نسبتين صحيحتين';
    errEl.style.display = 'block';
    return;
  }
  let error;
  if (currentSchoolId) {
    ({ error } = await sb.from('budget_share_settings')
      .upsert({ school_id: currentSchoolId, admin_share_percentage, carryover_percentage, updated_by: currentUserId }, { onConflict: 'school_id' }));
    if (error) {
      ({ error } = await sb.from('budget_share_settings').update({ admin_share_percentage, carryover_percentage, updated_by: currentUserId }).eq('id', 1));
    }
  } else {
    ({ error } = await sb.from('budget_share_settings').update({ admin_share_percentage, carryover_percentage, updated_by: currentUserId }).eq('id', 1));
  }
  if (error) {
    errEl.textContent = 'تعذر الحفظ: ' + error.message;
    errEl.style.display = 'block';
    return;
  }
  await loadShareSection();
});

document.getElementById('budget-share-close-submit') && document.getElementById('budget-share-close-submit').addEventListener('click', async () => {
  const errEl = document.getElementById('budget-share-error');
  errEl.style.display = 'none';
  const semester = document.getElementById('budget-share-close-semester').value;
  if (!semester) {
    errEl.textContent = 'اختر الفصل الدراسي المراد إقفاله أولًا';
    errEl.style.display = 'block';
    return;
  }

  const [settingsRows, { data: revenues }, { data: existing }] = await Promise.all([
    fetchShareSettings(),
    readScopedBySchool(scoped => {
      let q = sb.from('budget_revenues').select('amount, semester').eq('semester', semester).eq('revenue_type', 'مقصف');
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
    readScopedBySchool(scoped => {
      let q = sb.from('budget_semester_closures').select('id').eq('semester', semester);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q.maybeSingle();
    }),
  ]);
  const settings = settingsRows || { admin_share_percentage: 10, carryover_percentage: 0 };
  const totalRevenue = (revenues || []).reduce((s, r) => s + Number(r.amount), 0);
  const adminAmount = totalRevenue * (Number(settings.admin_share_percentage) / 100);
  const carryAmount = totalRevenue * (Number(settings.carryover_percentage) / 100);

  const msg = `سيتم تسجيل نهاية "${semester}":\n` +
    `إجمالي الإيراد: ${fmtAmount(totalRevenue)}\n` +
    `نصيب الإدارة (${settings.admin_share_percentage}%): ${fmtAmount(adminAmount)}\n` +
    `المدوَّر (${settings.carryover_percentage}%): ${fmtAmount(carryAmount)}\n` +
    (existing && existing.id ? '\nتنبيه: هذا الفصل مُقفل من قبل — بيتم استبدال القيم السابقة.' : '') +
    '\nهل تؤكد؟';
  if (!confirm(msg)) return;

  const payload = {
    semester, total_revenue: totalRevenue,
    admin_share_percentage: settings.admin_share_percentage, admin_share_amount: adminAmount,
    carryover_percentage: settings.carryover_percentage, carryover_amount: carryAmount,
    closed_by: currentUserId, closed_at: new Date().toISOString(),
  };

  let error;
  if (existing && existing.id) {
    ({ error } = await sb.from('budget_semester_closures').update(payload).eq('id', existing.id));
  } else {
    ({ error } = await writeWithSchool(extra => sb.from('budget_semester_closures').insert({ ...payload, ...extra })));
  }
  if (error) {
    errEl.textContent = 'تعذر تسجيل الإقفال: ' + error.message;
    errEl.style.display = 'block';
    return;
  }
  await loadShareSection();
  await loadDashboard();
});

/* ---------- دفعات السلفة والمدور: قائمة مفتوحة/مقفلة + تقرير إقفال قابل للطباعة ---------- */
// هذا القسم للمدير/صاحب الصلاحية الكاملة بس (نفس نطاق ظهور budget-settings-extra) - يحتاج قراءة
// كل طلبات الصرف المرتبطة (مو بس طلبات المستخدم نفسه) وهذا متاح فقط لهذا المستوى أصلًا بصلاحيات RLS
async function loadBatchesLists() {
  if (accessLevel() !== 'full') return;
  const openEl = document.getElementById('budget-batches-open-list');
  const closedEl = document.getElementById('budget-batches-closed-list');
  if (!openEl) return;
  openEl.innerHTML = '<p style="font-size:12px; color:var(--slate);">جارٍ التحميل...</p>';

  const [{ data: revs }, { data: reqs }] = await Promise.all([
    readScopedBySchool(scoped => {
      let q = sb.from('budget_revenues').select('id, description, amount, revenue_date, revenue_type')
        .in('revenue_type', ['سلفة', 'مدور سابق']).order('revenue_date', { ascending: false });
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
    readScopedBySchool(scoped => {
      let q = sb.from('budget_expense_requests')
        .select('id, statement_number, request_date, status, funding_revenue_id, beneficiary_name, budget_expense_items(amount, description)')
        .not('funding_revenue_id', 'is', null);
      if (scoped && currentSchoolId) q = q.eq('school_id', currentSchoolId);
      return q;
    }),
  ]);

  const reqsByBatch = new Map();
  (reqs || []).filter(r => r.status !== 'rejected').forEach(r => {
    if (!reqsByBatch.has(r.funding_revenue_id)) reqsByBatch.set(r.funding_revenue_id, []);
    reqsByBatch.get(r.funding_revenue_id).push(r);
  });

  batchesDetailedCache = (revs || []).map(b => {
    const linked = reqsByBatch.get(b.id) || [];
    const spent = linked.reduce((s, r) => s + (r.budget_expense_items || []).reduce((s2, it) => s2 + Number(it.amount || 0), 0), 0);
    const remaining = Number(b.amount) - spent;
    const lastDate = linked.reduce((max, r) => (!max || r.request_date > max ? r.request_date : max), null);
    return { ...b, spent, remaining, linked, isClosed: remaining <= 0.009, closedDate: remaining <= 0.009 ? lastDate : null };
  });

  const open = batchesDetailedCache.filter(b => !b.isClosed);
  const closed = batchesDetailedCache.filter(b => b.isClosed);

  const batchRow = (b) => {
    const pct = b.amount > 0 ? Math.min(100, Math.round(b.spent / Number(b.amount) * 100)) : 0;
    return `<div class="form-card" style="margin-bottom:8px; padding:12px 14px;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
        <div>
          <span class="badge ${b.revenue_type === 'سلفة' ? 'badge-gold' : 'badge-meadow'}">${esc(b.revenue_type)}</span>
          <strong style="margin-inline-start:6px;">${esc(b.description)}</strong>
        </div>
        <button class="text-action-btn budget-batch-print" data-id="${b.id}" style="width:auto;">🖨 طباعة التقرير</button>
      </div>
      <div style="font-size:12px; color:var(--slate); margin-top:6px;">
        المبلغ الأصلي: ${fmtAmount(b.amount)} — المصروف: ${fmtAmount(b.spent)} — المتبقي: <strong style="color:${b.isClosed ? 'var(--danger)' : 'var(--meadow)'};">${fmtAmount(b.remaining)}</strong>
        ${b.isClosed ? ` — <span style="color:var(--danger); font-weight:700;">تم إغلاق ${b.revenue_type === 'سلفة' ? 'السلفة' : 'المدور'}${b.closedDate ? ' بتاريخ ' + fmtDate(b.closedDate) : ''}${b.remaining < -0.009 ? ' (بالسالب)' : ''}</span>` : ''}
      </div>
      <div style="background:var(--sand); border-radius:6px; height:6px; margin-top:8px; overflow:hidden;">
        <div style="background:${b.isClosed ? 'var(--danger)' : 'var(--meadow)'}; height:100%; width:${pct}%;"></div>
      </div>
    </div>`;
  };

  openEl.innerHTML = open.length === 0
    ? '<p style="font-size:12px; color:var(--slate);">لا توجد دفعات سلفة أو مدور مفتوحة حاليًا</p>'
    : open.map(batchRow).join('');
  if (closedEl) {
    closedEl.innerHTML = closed.length === 0
      ? '<p style="font-size:12px; color:var(--slate);">لا توجد دفعات مقفلة بعد</p>'
      : closed.map(batchRow).join('');
  }

  document.querySelectorAll('.budget-batch-print').forEach(btn => {
    btn.addEventListener('click', () => printBatchReport(btn.dataset.id));
  });
}

function printBatchReport(batchId) {
  const b = batchesDetailedCache.find(x => x.id === batchId);
  if (!b) return;

  const rowsHtml = b.linked.length === 0
    ? '<tr><td colspan="5" style="color:#999;">لا توجد فواتير مرتبطة بهذه الدفعة</td></tr>'
    : b.linked.slice().sort((x, y) => (Number(x.statement_number) || 0) - (Number(y.statement_number) || 0) || String(x.request_date).localeCompare(String(y.request_date))).flatMap(r => (r.budget_expense_items || []).map(it => `
      <tr>
        <td>${r.statement_number}</td>
        <td>${fmtDate(r.request_date)}</td>
        <td style="text-align:right;">${esc(r.beneficiary_name)}</td>
        <td style="text-align:right;">${esc(it.description)}</td>
        <td>${fmtAmount(it.amount)}</td>
      </tr>`)).join('');

  const logoHtml = printLogo() ? `<img src="${printLogo()}" alt="شعار" style="height:54px;" />` : '';

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<title>تقرير ${b.isClosed ? 'إقفال' : ''} ${esc(b.revenue_type)} - ${esc(b.description)}</title>
<style>
  body { font-family: 'Tajawal', 'Tahoma', Arial, sans-serif; padding: 30px; color:#152238; -webkit-print-color-adjust: exact; print-color-adjust: exact; color-adjust: exact; }
  .doc { max-width: 900px; margin: 0 auto; }
  .header { display:flex; align-items:center; justify-content:space-between; border-bottom:2px solid #152238; padding-bottom:14px; margin-bottom:20px; }
  .header h1 { margin:0; font-size:20px; }
  .header p { margin:2px 0 0; font-size:12.5px; color:#6B7684; }
  table.meta { width:100%; border-collapse:collapse; margin-bottom:18px; }
  table.meta td { border:1px solid #ccc; padding:8px 10px; font-size:13px; }
  table.meta td.label { background:#f3f3f0; font-weight:bold; width:150px; }
  table.grid { width:100%; border-collapse:collapse; margin-bottom:20px; }
  table.grid th, table.grid td { border:1px solid #999; padding:6px 8px; font-size:12px; text-align:center; }
  table.grid th { background:#16233A; color:#fff; font-weight:600; }
  table.grid tbody tr:nth-child(even) { background:#f7f7f2; }
  table.grid tfoot td { font-weight:800; background:#eef1f6; }
  .status-badge { display:inline-block; padding:4px 14px; border-radius:20px; font-weight:700; font-size:13px; }
  h3 { font-size:14px; margin:18px 0 8px; }
  .footer-note { margin-top:24px; font-size:10.5px; color:#999; text-align:center; }
  @media print { body { padding:0; } }
</style>
</head>
<body>
  <div class="doc">
    <div class="header">
      ${logoHtml}
      <div style="text-align:center; flex:1;">
        <h1>تقرير ${b.revenue_type}</h1>
        <p>${esc(printOrgName())}</p>
      </div>
      <div style="width:54px;"></div>
    </div>

    <table class="meta">
      <tr><td class="label">الوصف</td><td>${esc(b.description)}</td><td class="label">النوع</td><td>${esc(b.revenue_type)}</td></tr>
      <tr><td class="label">تاريخ الإيداع</td><td>${fmtDate(b.revenue_date)}</td><td class="label">المبلغ الأصلي</td><td>${fmtAmount(b.amount)}</td></tr>
      <tr><td class="label">إجمالي المصروف</td><td>${fmtAmount(b.spent)}</td><td class="label">المتبقي</td><td>${fmtAmount(b.remaining)}</td></tr>
      <tr><td class="label">الحالة</td><td colspan="3"><span class="status-badge" style="background:${b.isClosed ? '#FBEAE9' : '#E7F5EC'}; color:${b.isClosed ? '#C0453D' : '#2E9155'};">${b.isClosed ? 'مقفلة' + (b.closedDate ? ' بتاريخ ' + fmtDate(b.closedDate) : '') : 'مفتوحة'}</span></td></tr>
    </table>

    <h3>الفواتير المصروفة من هذه الدفعة</h3>
    <table class="grid">
      <thead><tr><th style="width:70px;">رقم البيان</th><th style="width:90px;">التاريخ</th><th>يُصرف لـ</th><th>البيان</th><th style="width:80px;">المبلغ</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
      <tfoot><tr><td colspan="4">الإجمالي</td><td>${fmtAmount(b.spent)}</td></tr></tfoot>
    </table>

    <div class="footer-note">تمت الطباعة من نظام إدارة المدرسة — ${fmtDate(todayIso())}</div>
  </div>
</body>
</html>`;

  const win = window.open('', '_blank');
  if (!win) { alert('يرجى السماح بفتح نافذة منبثقة للطباعة'); return; }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 300);
}

/* ---------- التقرير الختامي للفصل (آلية تقرير المقصف المعتمدة) ----------
 * الإيراد = إيرادات المقصف للفصل، والمصروف = بيانات المقصف المصروفة للفصل.
 * لكل بند نسبة من الإيراد (مبلغه المخصص) يُطرح منه المصروف عليه، وتحته المستحقات
 * (نصيب الإدارة والمدور) ثم صافي الأرباح. ويُرفق كشف الإيرادات والمصروفات وحساب المدور والسلفة. */
const hijriDate = iso => { try { const p = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(new Date(iso + 'T12:00:00')); const g = t => (p.find(x => x.type === t) || {}).value || ''; return `${g('year')}/${g('month')}/${g('day')}`; } catch (e) { return iso || ''; } };
const hijriYear = iso => { try { return new Date(iso + 'T12:00:00').toLocaleDateString('en-u-ca-islamic-umalqura-nu-latn', { year: 'numeric' }).replace(/\D/g, ''); } catch (e) { return ''; } };
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function printFinalReport(semester) {
  const win = window.open('', '_blank');
  if (!win) { alert('يرجى السماح بفتح نافذة منبثقة للطباعة'); return; }
  win.document.write('<p style="font-family:Tahoma;text-align:center;margin-top:40px">جارٍ إعداد التقرير...</p>');
  const scoped = q => (currentSchoolId ? q.eq('school_id', currentSchoolId) : q);
  const [revR, reqR, catR, cloR, setR, stuR] = await Promise.all([
    scoped(sb.from('budget_revenues').select('id, description, amount, revenue_date, revenue_type, notes, semester')).order('revenue_date'),
    scoped(sb.from('budget_expense_requests').select('id, statement_number, request_date, status, semester, funding_source, funding_revenue_id, category_id, beneficiary_name, budget_expense_items(invoice_number, invoice_date, source, description, amount, sort_order)')).eq('status', 'confirmed'),
    scoped(sb.from('budget_categories').select('id, name, cap_percentage')),
    scoped(sb.from('budget_semester_closures').select('*')).eq('semester', semester).maybeSingle(),
    fetchShareSettings(),
    scoped(sb.from('students').select('id', { count: 'exact', head: true })),
  ]);
  const err = [revR, reqR, catR].find(r => r.error);
  if (err) { win.close(); alert('تعذر جلب البيانات: ' + err.error.message); return; }
  const revAll = revR.data || [], reqAll = reqR.data || [], cats = catR.data || [];
  const st = setR || { admin_share_percentage: 10, carryover_percentage: 0 };
  const rev = revAll.filter(r => (r.revenue_type || 'مقصف') === 'مقصف' && r.semester === semester).sort((a, b) => String(a.revenue_date).localeCompare(String(b.revenue_date)));
  const reqs = reqAll.filter(r => r.funding_source === 'المقصف' && r.semester === semester)
    .sort((a, b) => (Number(a.statement_number) || 0) - (Number(b.statement_number) || 0));
  const totalOf = r => (r.budget_expense_items || []).reduce((t, i) => t + Number(i.amount || 0), 0);
  const totalRev = rev.reduce((t, r) => t + Number(r.amount || 0), 0);
  const totalExp = reqs.reduce((t, r) => t + totalOf(r), 0);
  const clo = cloR && cloR.data;
  const adminPct = clo ? Number(clo.admin_share_percentage) : Number(st.admin_share_percentage);
  const carryPct = clo ? Number(clo.carryover_percentage) : Number(st.carryover_percentage);
  const adminAmt = clo ? Number(clo.admin_share_amount) : totalRev * adminPct / 100;
  const carryAmt = clo ? Number(clo.carryover_amount) : totalRev * carryPct / 100;
  const net = totalRev - totalExp - adminAmt - carryAmt;
  const lastDate = [...rev.map(r => r.revenue_date), ...reqs.map(r => r.request_date)].sort().pop() || todayIso();
  const year = hijriYear(lastDate);
  const catName = id => (cats.find(c => c.id === id) || {}).name || 'غير مصنّف';
  const catRows = cats.slice().sort((a, b) => Number(b.cap_percentage || 0) - Number(a.cap_percentage || 0)).map(c => {
    const pct = Number(c.cap_percentage || 0), alloc = totalRev * pct / 100;
    const spent = reqs.filter(r => r.category_id === c.id).reduce((t, r) => t + totalOf(r), 0);
    return { name: c.name, pct, alloc, spent, diff: alloc - spent };
  });
  const unc = reqs.filter(r => !cats.some(c => c.id === r.category_id)).reduce((t, r) => t + totalOf(r), 0);
  if (unc > 0) catRows.push({ name: 'غير مصنّف', pct: 0, alloc: 0, spent: unc, diff: -unc });
  const sumPct = catRows.reduce((t, c) => t + c.pct, 0), sumAlloc = catRows.reduce((t, c) => t + c.alloc, 0), sumSpent = catRows.reduce((t, c) => t + c.spent, 0);
  const diffCell = d => `<td class="${d < -0.004 ? 'neg' : ''}">${d < -0.004 ? '(' + money(-d) + ')' : money(d)}</td>`;

  // كل فاتورة سطر (المصروفات تفصيلًا)
  const lines = reqs.flatMap(r => (r.budget_expense_items || []).slice().sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
    .map(i => ({ st: r.statement_number, date: i.invoice_date || r.request_date, src: i.source, inv: i.invoice_number, desc: i.description, cat: catName(r.category_id), cid: r.category_id, amount: Number(i.amount || 0) })));

  // حساب المدور والسلفة: كل دفعة وما صُرف منها
  const funds = revAll.filter(r => ['مدور سابق', 'سلفة'].includes(r.revenue_type) && (!r.semester || r.semester === semester)).map(b => {
    const linked = reqAll.filter(r => r.funding_revenue_id === b.id).sort((x, y) => (Number(x.statement_number) || 0) - (Number(y.statement_number) || 0));
    const spent = linked.reduce((t, r) => t + totalOf(r), 0);
    return { ...b, linked, spent, rest: Number(b.amount) - spent };
  });

  const head = [schoolBrand.name || printOrgName(), year ? `العام الدراسي ${year}هـ` : '', semester];
  const page = (body, cls = '') => `<section class="pg ${cls}">${officialFrame(body, head)}</section>`;
  const signs = `<div class="sgn"><div><b>معدّ التقرير</b><span>${esc(currentProfile.full_name || '')}</span><i>التوقيع: ...........................</i></div>
    <div><b>مدير المدرسة</b><span>${esc(schoolBrand.principal || '')}</span><i>التوقيع: ...........................</i></div></div>`;

  const p1 = `<h1 class="tt">التقرير الختامي لميزانية المقصف المدرسي</h1><p class="st">${esc(semester)}${year ? ` — العام الدراسي ${year}هـ` : ''}</p>
    <div class="kp">
      <div><span>عدد الطلاب</span><b>${stuR && stuR.count != null ? stuR.count : '—'}</b></div>
      <div><span>الإيرادات</span><b>${money(totalRev)}</b></div>
      <div><span>المصروفات</span><b>${money(totalExp)}</b></div>
      <div class="hl"><span>الأرباح (الإيرادات − المصروفات)</span><b>${money(totalRev - totalExp)}</b></div>
    </div>
    <h2>بنود الصرف</h2>
    <table class="g"><thead><tr><th>البند</th><th>النسبة</th><th>المبلغ المخصص</th><th>المصروف</th><th>المتبقي (التجاوز)</th></tr></thead>
      <tbody>${catRows.map(c => `<tr><td class="r">${esc(c.name)}</td><td>${c.pct}%</td><td>${money(c.alloc)}</td><td>${money(c.spent)}</td>${diffCell(c.diff)}</tr>`).join('')}</tbody>
      <tfoot><tr><td class="r">المجموع</td><td>${sumPct}%</td><td>${money(sumAlloc)}</td><td>${money(sumSpent)}</td>${diffCell(sumAlloc - sumSpent)}</tr></tfoot></table>
    <h2>المستحقات</h2>
    <table class="g"><thead><tr><th>البند</th><th>النسبة</th><th>المبلغ</th></tr></thead>
      <tbody><tr><td class="r">نصيب الإدارة</td><td>${adminPct}%</td><td>${money(adminAmt)}</td></tr><tr><td class="r">مدور العام الجديد</td><td>${carryPct}%</td><td>${money(carryAmt)}</td></tr></tbody>
      <tfoot><tr><td class="r">المجموع</td><td>${adminPct + carryPct}%</td><td>${money(adminAmt + carryAmt)}</td></tr></tfoot></table>
    <h2>ملخص الحساب</h2>
    <table class="g sm"><tbody>
      <tr><td class="r">إيرادات المقصف</td><td>${money(totalRev)}</td></tr>
      <tr><td class="r">المصروفات</td><td>(${money(totalExp)})</td></tr>
      <tr><td class="r">نصيب الإدارة ${adminPct}%</td><td>(${money(adminAmt)})</td></tr>
      <tr><td class="r">مدور العام الجديد ${carryPct}%</td><td>(${money(carryAmt)})</td></tr></tbody>
      <tfoot><tr><td class="r">صافي أرباح ${esc(semester)}</td><td class="${net < 0 ? 'neg' : ''}">${money(net)}</td></tr></tfoot></table>
    <p class="nt">المبالغ بالريال السعودي. القيم بين قوسين مطروحة أو متجاوزة.${clo ? '' : ' لم يُسجَّل إقفال هذا الفصل بعد، فالمستحقات محسوبة من النسب الحالية.'}</p>${signs}`;

  const p2 = `<h1 class="tt">كشف إيرادات المقصف المدرسي</h1><p class="st">${esc(semester)}</p>
    <table class="g"><thead><tr><th>م</th><th>البيان</th><th>التاريخ</th><th>الفترة / ملاحظات</th><th>المبلغ</th></tr></thead>
    <tbody>${rev.map((r, i) => `<tr><td>${i + 1}</td><td class="r">${esc(r.description)}</td><td>${hijriDate(r.revenue_date)}</td><td class="r">${esc(r.notes || '')}</td><td>${money(r.amount)}</td></tr>`).join('') || '<tr><td colspan="5">لا توجد إيرادات</td></tr>'}</tbody>
    <tfoot><tr><td colspan="4">المجموع</td><td>${money(totalRev)}</td></tr></tfoot></table>
    <h1 class="tt" style="margin-top:22px">كشف مصروفات المقصف المدرسي</h1>
    <table class="g x"><thead><tr><th>م</th><th>رقم البيان</th><th>الجهة</th><th>رقم الفاتورة</th><th>تاريخها</th><th>الوصف</th><th>البند</th><th>القيمة</th></tr></thead>
    <tbody>${lines.map((l, i) => `<tr><td>${i + 1}</td><td>${l.st}</td><td class="r">${esc(l.src || '')}</td><td class="nb">${esc(l.inv || '—')}</td><td>${hijriDate(l.date)}</td><td class="r">${esc(l.desc || '')}</td><td>${esc(l.cat)}</td><td>${money(l.amount)}</td></tr>`).join('') || '<tr><td colspan="8">لا توجد مصروفات</td></tr>'}</tbody>
    <tfoot><tr><td colspan="7">المجموع</td><td>${money(totalExp)}</td></tr></tfoot></table>`;

  const groups = catRows.map(c => ({ ...c, ls: lines.filter(l => (c.name === 'غير مصنّف' ? !cats.some(k => k.id === l.cid) : catName(l.cid) === c.name)) }));
  const p3 = `<h1 class="tt">المصروفات حسب البنود</h1><p class="st">${esc(semester)}</p>
    ${groups.map(g => `<h2>${esc(g.name)} <small>(${g.pct}% — المخصص ${money(g.alloc)})</small></h2>
      <table class="g x"><thead><tr><th>م</th><th>رقم البيان</th><th>الجهة</th><th>رقم الفاتورة</th><th>تاريخها</th><th>الوصف</th><th>القيمة</th></tr></thead>
      <tbody>${g.ls.map((l, i) => `<tr><td>${i + 1}</td><td>${l.st}</td><td class="r">${esc(l.src || '')}</td><td class="nb">${esc(l.inv || '—')}</td><td>${hijriDate(l.date)}</td><td class="r">${esc(l.desc || '')}</td><td>${money(l.amount)}</td></tr>`).join('') || '<tr><td colspan="7">لا يوجد صرف على هذا البند</td></tr>'}</tbody>
      <tfoot><tr><td colspan="6">المجموع</td><td>${money(g.spent)}</td></tr></tfoot></table>`).join('')}`;

  const p4 = funds.length ? `<h1 class="tt">كشف حساب المدور والسلفة</h1><p class="st">حسابات مستقلة عن إيراد المقصف</p>
    ${funds.map(f => `<h2>${esc(f.revenue_type === 'سلفة' ? 'السلفة' : 'المدور')}: ${esc(f.description)}</h2>
      <table class="g sm"><tbody><tr><td class="r">الإيداع — ${hijriDate(f.revenue_date)}</td><td>${money(f.amount)}</td></tr><tr><td class="r">المصروف</td><td>(${money(f.spent)})</td></tr></tbody>
      <tfoot><tr><td class="r">الرصيد</td><td class="${f.rest < -0.004 ? 'neg' : ''}">${f.rest < -0.004 ? '(' + money(-f.rest) + ')' : money(f.rest)}</td></tr></tfoot></table>
      <table class="g x"><thead><tr><th>رقم البيان</th><th>الجهة</th><th>رقم الفاتورة</th><th>تاريخها</th><th>الوصف</th><th>البند</th><th>القيمة</th></tr></thead>
      <tbody>${f.linked.flatMap(r => (r.budget_expense_items || []).map(i => `<tr><td>${r.statement_number}</td><td class="r">${esc(i.source || '')}</td><td class="nb">${esc(i.invoice_number || '—')}</td><td>${hijriDate(i.invoice_date || r.request_date)}</td><td class="r">${esc(i.description || '')}</td><td>${esc(catName(r.category_id))}</td><td>${money(i.amount)}</td></tr>`)).join('') || '<tr><td colspan="7">لا يوجد صرف</td></tr>'}</tbody></table>`).join('')}` : '';

  const css = `@page{ size:A4; margin:11mm 12mm; } *{ box-sizing:border-box; }
    body{ margin:0; font-family:Calibri, Tahoma, Arial, sans-serif; color:#13233F; font-size:12.5px; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .bar{ position:sticky; top:0; background:#13233F; padding:8px 14px; text-align:left; z-index:3; } .bar button{ font:inherit; font-weight:700; border:0; border-radius:8px; padding:6px 16px; background:#1D9E75; color:#fff; cursor:pointer; }
    .pg{ max-width:186mm; margin:0 auto; padding:10px 0 18px; } .pg + .pg{ break-before:page; page-break-before:always; }
    ${OFFICIAL_CSS}
    h1.tt{ font-size:18px; text-align:center; margin:4px auto 2px; } p.st{ text-align:center; margin:0 0 12px; color:#4A5872; font-weight:700; }
    h2{ font-size:14px; margin:14px 0 6px; padding-inline-start:8px; border-inline-start:4px solid #2C4A7C; } h2 small{ font-weight:400; color:#4A5872; font-size:11.5px; }
    .kp{ display:grid; grid-template-columns:repeat(4,1fr); gap:8px; margin-bottom:6px; } .kp div{ border:1.5px solid #C9D5E8; border-radius:10px; padding:8px 10px; text-align:center; background:#F6F9FD; }
    .kp span{ display:block; font-size:11px; color:#4A5872; font-weight:700; } .kp b{ font-size:17px; } .kp .hl{ background:#13233F; border-color:#13233F; color:#fff; } .kp .hl span{ color:#BFD3F0; }
    table.g{ width:100%; border-collapse:collapse; margin-bottom:6px; } table.g th, table.g td{ border:1px solid #9AA6BA; padding:5px 7px; text-align:center; }
    table.g th{ background:#13233F; color:#fff; font-weight:700; } table.g tbody tr:nth-child(even) td{ background:#F6F8FB; } table.g tfoot td{ background:#E6ECF5; font-weight:800; }
    table.g td.r{ text-align:right; } table.g td.neg{ color:#B3261E; font-weight:800; } table.g.sm{ width:65%; } table.g.x td, table.g.x th{ font-size:11px; padding:4px 5px; } table.g.x td:not(.r){ white-space:nowrap; } td.nb{ direction:ltr; font-size:10px !important; }
    table.g tfoot{ display:table-row-group; } table.g tr{ break-inside:avoid; } p.nt{ font-size:10.5px; color:#4A5872; margin:8px 0 0; }
    .sgn{ display:flex; justify-content:space-between; margin-top:26px; } .sgn div{ width:42%; display:flex; flex-direction:column; align-items:center; gap:6px; text-align:center; } .sgn i{ font-style:normal; }
    @media print{ .bar{ display:none; } .pg{ max-width:none; padding:0; } }`;
  win.document.open();
  win.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>التقرير الختامي - ${esc(semester)}</title><style>${css}</style></head><body><div class="bar"><button onclick="window.print()">طباعة</button></div>${page(p1)}${page(p2)}${page(p3)}${p4 ? page(p4) : ''}</body></html>`);
  win.document.close();
}

/* ---------- مؤشرات سقف الصرف لكل بند (% من إجمالي الإيراد) ---------- */
function renderCategoryCaps(totalRevenue, expList) {
  const wrap = document.getElementById('budget-category-caps');
  if (!wrap) return;

  const spentByCategory = new Map();
  expList.forEach(e => {
    if (e.category_id == null) return;
    spentByCategory.set(e.category_id, (spentByCategory.get(e.category_id) || 0) + e.amount);
  });

  const capped = categoriesCache.filter(c => c.cap_percentage != null && c.cap_percentage !== '');
  if (capped.length === 0) {
    wrap.innerHTML = '';
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');

  const rows = capped.map(c => {
    const cap = totalRevenue * (Number(c.cap_percentage) / 100);
    const spent = spentByCategory.get(c.id) || 0;
    const pct = cap > 0 ? (spent / cap) * 100 : (spent > 0 ? 100 : 0);
    const clampedPct = Math.max(0, Math.min(100, pct));
    let color = 'var(--green)', bg = 'var(--green-light)';
    if (pct > 80) { color = 'var(--danger)'; bg = 'var(--danger-light)'; }
    else if (pct > 50) { color = '#B8860B'; bg = '#FBF3D9'; }

    return `<div style="margin-bottom:12px;">
      <div style="display:flex; justify-content:space-between; font-size:12.5px; margin-bottom:4px;">
        <span style="font-weight:600;">${esc(c.name)}</span>
        <span style="color:${color}; font-weight:700;">${fmtAmount(spent)} / ${fmtAmount(cap)} (${Math.round(pct)}%)</span>
      </div>
      <div style="height:9px; border-radius:6px; background:${bg}; overflow:hidden;">
        <div style="height:100%; width:${clampedPct}%; background:${color}; border-radius:6px;"></div>
      </div>
    </div>`;
  }).join('');

  wrap.innerHTML = `<h4 style="margin-bottom:10px;">نسب الصرف حسب سقف كل بند</h4>${rows}`;
}

let chartLibPromise = null;
function loadChartLib() {
  if (window.Chart) return Promise.resolve();
  if (chartLibPromise) return chartLibPromise;
  chartLibPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.0/chart.umd.min.js';
    s.onload = resolve;
    s.onerror = () => { chartLibPromise = null; reject(new Error('تعذر تحميل مكتبة الرسوم البيانية')); };
    document.head.appendChild(s);
  });
  return chartLibPromise;
}

function monthLabel(iso) {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('ar-SA-u-ca-gregory', { month: 'short', year: '2-digit' });
}

async function loadCharts(revList, expList, byCategory) {
  try {
    await loadChartLib();
  } catch (e) {
    return; // ما فيه اتصال بالإنترنت أو فشل تحميل المكتبة - نتجاهل الرسوم ونكتفي بالبطاقات
  }

  const monthMap = new Map(); // key: 'YYYY-MM' -> {label, rev, exp}
  revList.forEach(r => {
    const key = r.revenue_date.slice(0, 7);
    if (!monthMap.has(key)) monthMap.set(key, { label: monthLabel(r.revenue_date), rev: 0, exp: 0 });
    monthMap.get(key).rev += Number(r.amount);
  });
  expList.forEach(e => {
    const key = e.expense_date.slice(0, 7);
    if (!monthMap.has(key)) monthMap.set(key, { label: monthLabel(e.expense_date), rev: 0, exp: 0 });
    monthMap.get(key).exp += e.amount;
  });
  const monthKeys = Array.from(monthMap.keys()).sort();
  const monthLabels = monthKeys.map(k => monthMap.get(k).label);
  const monthRev = monthKeys.map(k => monthMap.get(k).rev);
  const monthExp = monthKeys.map(k => monthMap.get(k).exp);

  const barCtx = document.getElementById('budget-bar-chart');
  if (barChartInstance) barChartInstance.destroy();
  barChartInstance = new Chart(barCtx, {
    type: 'bar',
    data: {
      labels: monthLabels.length ? monthLabels : ['لا توجد بيانات'],
      datasets: [
        { label: 'إيرادات', data: monthRev.length ? monthRev : [0], backgroundColor: '#1D3F73', borderRadius: 6, maxBarThickness: 26 },
        { label: 'مصروفات', data: monthExp.length ? monthExp : [0], backgroundColor: '#B3413A', borderRadius: 6, maxBarThickness: 26 },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom', labels: { font: { family: 'IBM Plex Sans Arabic', size: 10 }, usePointStyle: true, boxWidth: 8 } } },
      scales: {
        x: { grid: { display: false }, ticks: { font: { family: 'IBM Plex Sans Arabic', size: 9 } } },
        y: { grid: { color: '#F1EFE7' }, ticks: { font: { family: 'IBM Plex Sans Arabic', size: 9 } } },
      },
    },
  });

  const catLabels = Array.from(byCategory.keys());
  const catData = Array.from(byCategory.values());
  const catColors = catLabels.map((_, i) => DONUT_COLORS[i % DONUT_COLORS.length]);

  const donutCtx = document.getElementById('budget-donut-chart');
  if (donutChartInstance) donutChartInstance.destroy();
  donutChartInstance = new Chart(donutCtx, {
    type: 'doughnut',
    data: { labels: catLabels.length ? catLabels : ['لا توجد مصروفات معتمدة بعد'], datasets: [{ data: catData.length ? catData : [1], backgroundColor: catData.length ? catColors : ['#E3E1D8'], borderWidth: 0 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: { legend: { display: false } } },
  });

  const legendWrap = document.getElementById('budget-donut-legend');
  legendWrap.innerHTML = '';
  const total = catData.reduce((a, b) => a + b, 0);
  catLabels.forEach((l, i) => {
    const pct = total ? Math.round(catData[i] / total * 100) : 0;
    const row = document.createElement('div');
    row.style.cssText = 'display:flex; align-items:center; gap:8px; font-size:12.5px; margin-top:6px;';
    row.innerHTML = `<span style="width:9px; height:9px; border-radius:50%; flex-shrink:0; background:${catColors[i]};"></span><span style="flex:1;">${esc(l)}</span><span style="color:var(--slate);">${pct}%</span>`;
    legendWrap.appendChild(row);
  });
}
