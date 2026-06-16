/**
 * FinTrack – Income & Expense Calculator
 * script.js
 *
 * Features:
 *  - CRUD: Create, Read, Update, Delete entries
 *  - Filter by All / Income / Expense (radio buttons)
 *  - Running totals: net balance, total income, total expense
 *  - LocalStorage persistence across sessions
 *  - Form validation with inline error messages
 *  - Toast notifications for user feedback
 *  - Responsive, accessible markup updates
 */

'use strict';

/* ─────────────────────────────────────────────────────────────
   1. STATE
───────────────────────────────────────────────────────────── */

/** @type {{ id: string, type: 'income'|'expense', description: string, amount: number, date: string }[]} */
let entries = [];

/**
 * ID of the entry currently being edited.
 * null = form is in "Add" mode.
 * @type {string|null}
 */
let editingId = null;

/** Current filter selection */
let activeFilter = 'all';

/* ─────────────────────────────────────────────────────────────
   2. DOM REFERENCES
───────────────────────────────────────────────────────────── */
const form         = document.getElementById('entry-form');
const formHeading  = document.getElementById('form-heading');
const submitBtn    = document.getElementById('submit-btn');
const resetBtn     = document.getElementById('reset-btn');
const descInput    = document.getElementById('description');
const amountInput  = document.getElementById('amount');
const dateInput    = document.getElementById('entry-date');
const descError    = document.getElementById('desc-error');
const amtError     = document.getElementById('amt-error');

const netBalanceEl  = document.getElementById('net-balance');
const totalIncomeEl = document.getElementById('total-income');
const totalExpenseEl= document.getElementById('total-expense');
const balanceBadge  = document.getElementById('balance-badge');

const entryList    = document.getElementById('entry-list');
const emptyState   = document.getElementById('empty-state');
const entryCountEl = document.getElementById('entry-count');
const toast        = document.getElementById('toast');

/** All type radio buttons (income / expense in the form) */
const typeRadios   = document.querySelectorAll('input[name="type"]');

/** All filter radio buttons */
const filterRadios = document.querySelectorAll('input[name="filter"]');

/* ─────────────────────────────────────────────────────────────
   3. LOCALSTORAGE HELPERS
───────────────────────────────────────────────────────────── */

const STORAGE_KEY = 'fintrack_entries';

/** Load entries from localStorage */
function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    entries = raw ? JSON.parse(raw) : [];
  } catch {
    entries = [];
  }
}

/** Persist current entries array to localStorage */
function saveToStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

/* ─────────────────────────────────────────────────────────────
   4. UTILITIES
───────────────────────────────────────────────────────────── */

/** Generate a lightweight unique ID */
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/** Format a number as Indian Rupee string */
function fmt(n) {
  return '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Format ISO date string to human-readable */
function fmtDate(iso) {
  if (!iso) return '–';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Return today's date as YYYY-MM-DD */
function todayISO() {
  return new Date().toISOString().split('T')[0];
}

/** Get the currently selected type from the form radio buttons */
function getSelectedType() {
  for (const r of typeRadios) if (r.checked) return r.value;
  return 'income';
}

/** Set the type radio in the form */
function setSelectedType(type) {
  typeRadios.forEach(r => { r.checked = r.value === type; });
}

/* ─────────────────────────────────────────────────────────────
   5. VALIDATION
───────────────────────────────────────────────────────────── */

/** Validate form inputs. Returns true if valid. */
function validate() {
  let valid = true;
  const desc   = descInput.value.trim();
  const amount = parseFloat(amountInput.value);

  // Description
  if (!desc) {
    descError.textContent = 'Description is required.';
    descInput.classList.add('is-error');
    valid = false;
  } else {
    descError.textContent = '';
    descInput.classList.remove('is-error');
  }

  // Amount
  if (!amountInput.value || isNaN(amount) || amount <= 0) {
    amtError.textContent = 'Enter a valid amount greater than 0.';
    amountInput.classList.add('is-error');
    valid = false;
  } else {
    amtError.textContent = '';
    amountInput.classList.remove('is-error');
  }

  return valid;
}

/* ─────────────────────────────────────────────────────────────
   6. SUMMARY / TOTALS
───────────────────────────────────────────────────────────── */

/** Recalculate and render the three summary cards */
function renderSummary() {
  const totalIncome  = entries.filter(e => e.type === 'income') .reduce((s, e) => s + e.amount, 0);
  const totalExpense = entries.filter(e => e.type === 'expense').reduce((s, e) => s + e.amount, 0);
  const net          = totalIncome - totalExpense;

  netBalanceEl.textContent   = fmt(net);
  totalIncomeEl.textContent  = fmt(totalIncome);
  totalExpenseEl.textContent = fmt(totalExpense);

  // Badge on balance card
  if (net > 0) {
    balanceBadge.textContent = 'Surplus';
    balanceBadge.className   = 'card-badge badge--pos';
  } else if (net < 0) {
    balanceBadge.textContent = 'Deficit';
    balanceBadge.className   = 'card-badge badge--neg';
  } else {
    balanceBadge.textContent = 'Balanced';
    balanceBadge.className   = 'card-badge badge--zero';
  }

  // Colour the net balance amount itself
  netBalanceEl.style.color = net > 0
    ? 'var(--balance-pos)'
    : net < 0
    ? 'var(--balance-neg)'
    : 'var(--balance-zero)';
}

/* ─────────────────────────────────────────────────────────────
   7. ENTRY LIST RENDERING
───────────────────────────────────────────────────────────── */

/** Build and render the filtered list of entries */
function renderList() {
  const filtered = entries.filter(e => {
    if (activeFilter === 'all') return true;
    return e.type === activeFilter;
  });

  // Sort by date descending (most recent first), then by insertion order
  filtered.sort((a, b) => {
    if (!a.date && !b.date) return 0;
    if (!a.date) return 1;
    if (!b.date) return -1;
    return b.date.localeCompare(a.date);
  });

  // Update count label
  const noun = filtered.length === 1 ? 'entry' : 'entries';
  entryCountEl.textContent = `${filtered.length} ${noun}`;

  // Clear current list
  entryList.innerHTML = '';

  if (filtered.length === 0) {
    emptyState.classList.add('is-visible');
    return;
  }

  emptyState.classList.remove('is-visible');

  filtered.forEach(entry => {
    const li = document.createElement('li');
    li.className = 'entry-item';
    li.dataset.id = entry.id;

    li.innerHTML = `
      <span class="entry-dot entry-dot--${entry.type}" aria-hidden="true"></span>

      <div class="entry-info">
        <p class="entry-desc" title="${escHtml(entry.description)}">${escHtml(entry.description)}</p>
        <div class="entry-meta">
          <span class="entry-date">${fmtDate(entry.date)}</span>
          <span class="entry-type-badge entry-type-badge--${entry.type}">
            ${entry.type === 'income' ? 'Income' : 'Expense'}
          </span>
        </div>
      </div>

      <span class="entry-amount entry-amount--${entry.type}">
        ${entry.type === 'expense' ? '−' : '+'}${fmt(entry.amount)}
      </span>

      <div class="entry-actions">
        <button
          class="btn btn--edit-sm"
          aria-label="Edit entry: ${escHtml(entry.description)}"
          onclick="startEdit('${entry.id}')"
        >Edit</button>
        <button
          class="btn btn--danger-sm"
          aria-label="Delete entry: ${escHtml(entry.description)}"
          onclick="deleteEntry('${entry.id}')"
        >Delete</button>
      </div>
    `;

    entryList.appendChild(li);
  });
}

/** Escape HTML to prevent XSS in dynamic content */
function escHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ─────────────────────────────────────────────────────────────
   8. FULL RENDER (summary + list)
───────────────────────────────────────────────────────────── */
function render() {
  renderSummary();
  renderList();
}

/* ─────────────────────────────────────────────────────────────
   9. FORM HELPERS
───────────────────────────────────────────────────────────── */

/** Reset the form to "Add" mode */
function resetForm() {
  editingId = null;
  form.reset();
  setSelectedType('income');
  dateInput.value = todayISO();

  // Clear errors
  descError.textContent = '';
  amtError.textContent  = '';
  descInput.classList.remove('is-error');
  amountInput.classList.remove('is-error');

  // Restore heading & button
  formHeading.textContent  = 'Add Entry';
  submitBtn.textContent    = 'Add Entry';
  submitBtn.className      = 'btn btn--primary'; // removes colour variants
  updateSubmitBtnColor();
}

/** Tint the submit button to match the selected type */
function updateSubmitBtnColor() {
  const type = getSelectedType();
  submitBtn.classList.remove('btn--income', 'btn--expense');
  submitBtn.classList.add('btn--primary', `btn--${type}`);
}

/* ─────────────────────────────────────────────────────────────
   10. CRUD OPERATIONS
───────────────────────────────────────────────────────────── */

/**
 * CREATE – add a new entry from the form values.
 * Called internally by the form submit handler.
 */
function createEntry() {
  const entry = {
    id:          uid(),
    type:        getSelectedType(),
    description: descInput.value.trim(),
    amount:      parseFloat(parseFloat(amountInput.value).toFixed(2)),
    date:        dateInput.value || todayISO(),
  };

  entries.unshift(entry); // prepend for natural newest-first ordering
  saveToStorage();
  render();
  showToast(`${entry.type === 'income' ? 'Income' : 'Expense'} added ✓`);
  resetForm();
}

/**
 * READ – populate the form for editing an existing entry.
 * @param {string} id
 */
window.startEdit = function (id) {
  const entry = entries.find(e => e.id === id);
  if (!entry) return;

  editingId = id;

  // Populate form
  setSelectedType(entry.type);
  descInput.value   = entry.description;
  amountInput.value = entry.amount;
  dateInput.value   = entry.date || '';

  // Update UI to "Edit" mode
  formHeading.textContent = 'Edit Entry';
  submitBtn.textContent   = 'Save Changes';
  updateSubmitBtnColor();

  // Scroll to form smoothly
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  descInput.focus();
};

/**
 * UPDATE – save changes from the form to an existing entry.
 * Called internally by the form submit handler when editingId is set.
 */
function updateEntry() {
  const idx = entries.findIndex(e => e.id === editingId);
  if (idx === -1) { resetForm(); return; }

  entries[idx] = {
    ...entries[idx],
    type:        getSelectedType(),
    description: descInput.value.trim(),
    amount:      parseFloat(parseFloat(amountInput.value).toFixed(2)),
    date:        dateInput.value || entries[idx].date,
  };

  saveToStorage();
  render();
  showToast('Entry updated ✓');
  resetForm();
}

/**
 * DELETE – remove an entry by ID.
 * @param {string} id
 */
window.deleteEntry = function (id) {
  const entry = entries.find(e => e.id === id);
  if (!entry) return;

  // Optimistic confirmation via the list item itself
  const li = entryList.querySelector(`[data-id="${id}"]`);
  if (li) {
    li.style.opacity   = '0';
    li.style.transform = 'translateX(20px)';
    li.style.transition = 'opacity 0.2s, transform 0.2s';
  }

  setTimeout(() => {
    entries = entries.filter(e => e.id !== id);

    // If we were editing this entry, cancel edit mode
    if (editingId === id) resetForm();

    saveToStorage();
    render();
    showToast('Entry deleted');
  }, 200);
};

/* ─────────────────────────────────────────────────────────────
   11. TOAST NOTIFICATION
───────────────────────────────────────────────────────────── */
let toastTimer = null;

/** Show a brief status toast */
function showToast(message, duration = 2400) {
  toast.textContent = message;
  toast.classList.add('show');

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), duration);
}

/* ─────────────────────────────────────────────────────────────
   12. EVENT LISTENERS
───────────────────────────────────────────────────────────── */

// Form submit – handles both Create and Update
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!validate()) return;

  if (editingId) {
    updateEntry();
  } else {
    createEntry();
  }
});

// Reset button
resetBtn.addEventListener('click', () => {
  resetForm();
  showToast('Form cleared');
});

// Tint submit button when type radio changes
typeRadios.forEach(r => r.addEventListener('change', updateSubmitBtnColor));

// Filter radio buttons
filterRadios.forEach(r => {
  r.addEventListener('change', () => {
    activeFilter = r.value;
    renderList();
  });
});

// Dismiss errors on input
descInput.addEventListener('input',   () => { descError.textContent = ''; descInput.classList.remove('is-error'); });
amountInput.addEventListener('input', () => { amtError.textContent  = ''; amountInput.classList.remove('is-error'); });

/* ─────────────────────────────────────────────────────────────
   13. INIT
───────────────────────────────────────────────────────────── */
(function init() {
  loadFromStorage();
  dateInput.value = todayISO();   // default date = today
  updateSubmitBtnColor();
  render();
})();