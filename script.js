(() => {
  const COMPONENTS = {
    quiz: { label: 'Quiz', weight: 0.20 },
    lab: { label: 'Laboratory', weight: 0.30 },
    assign: { label: 'Assignment', weight: 0.10 }
  };

  // Fixed weights for the grade-table rows
  const FIXED_SUBJECTS = [
    { key: 'Quiz', weight: 0.20 },
    { key: 'Laboratory', weight: 0.30 },
    { key: 'Assignment', weight: 0.10 },
    { key: 'Attendance', weight: 0.10 },
    { key: 'Major Exam', weight: 0.30 }
  ];

  const storageKey = 'it_grading_submitted_records_v1';

  let submittedRecords = [];

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function clampNum(v, min, max) {
    const n = Number(v);
    if (Number.isNaN(n)) return min;
    return Math.min(max, Math.max(min, n));
  }

  function init() {
    loadRecords();
    seedDefaultGradeRows();
    wireEvents();
    renderRecords();
    recalcAll();

    // Buttons / form controls
    $('#addSubjectBtn')?.addEventListener('click', addSubject);
    $('#submitGradesBtn')?.addEventListener('click', submitGrades);

    // Component initial item inputs
    ['quiz', 'lab', 'assign'].forEach((k) => {
      // totals already 0; user can add items
      updateComponent(k);
    });
  }

  function seedDefaultGradeRows() {
    const tbody = $('#gradeTable tbody');
    if (!tbody) return;

    // If there are already rows present, keep them.
    if (tbody.querySelectorAll('tr').length > 0) return;

    const rowsHtml = FIXED_SUBJECTS.map((s) => {
      return `
        <tr>
          <td>${s.key} <span class="weight">(${Math.round(s.weight * 100)}%)</span></td>
          <td><input type="number" class="grade" min="0" max="100" step="0.01"></td>
          <td class="equiv">0.00</td>
          <td>
            <div class="row-actions">
              <button class="btn btn-yellow btn-sm" data-action="edit">Edit</button>
              <button class="btn btn-red btn-sm" data-action="delete">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    tbody.insertAdjacentHTML('beforeend', rowsHtml);
  }

  function wireEvents() {
    // Event delegation for table inputs and row actions
    $('#gradeTable')?.addEventListener('input', (e) => {
      if (!(e.target instanceof HTMLInputElement)) return;
      if (!e.target.classList.contains('grade')) return;
      recalcRowEquiv(e.target);
      recalcAverage();
    });

    $('#gradeTable')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const tr = btn.closest('tr');
      if (!tr) return;

      if (btn.dataset.action === 'delete') {
        tr.classList.add('remove-anim');
        setTimeout(() => {
          tr.remove();
          recalcAverage();
        }, 180);
        // no need to update component-driven subjects; it will stay synced when components change.
      }
      if (btn.dataset.action === 'edit') {
        const subjectCell = tr.children[0];
        const currentName = subjectCell.childNodes[0].textContent.trim();
        const newName = prompt('Edit Subject Name:', currentName);
        if (newName) {
          // Keep weight suffix if present.
          const weightEl = subjectCell.querySelector('.weight');
          subjectCell.childNodes.forEach((n) => {
            if (n.nodeType === Node.TEXT_NODE) n.textContent = '';
          });
          subjectCell.insertBefore(document.createTextNode(newName + ' '), weightEl);
        }
      }
    });

    // Records table actions (delegation)
    $('#recordsBody')?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-record-id]');
      if (!btn) return;
      const id = Number(btn.dataset.recordId);
      if (Number.isNaN(id)) return;
      if (!confirm('Are you sure you want to delete this record?')) return;
      submittedRecords = submittedRecords.filter((r) => r.id !== id);
      saveRecords();
      renderRecords();
    });

    // Component section: add buttons
    $('#addQuizBtn')?.addEventListener('click', () => addItem('quiz'));
    $('#addLabBtn')?.addEventListener('click', () => addItem('lab'));
    $('#addAssignBtn')?.addEventListener('click', () => addItem('assign'));
  }

  function addItem(type) {
    const container = document.getElementById(type + 'Container');
    if (!container) return;

    const count = container.children.length + 1;
    const label = type === 'quiz' ? 'Q' : type === 'lab' ? 'L' : 'A';

    const item = document.createElement('div');
    item.className = 'item';

    item.innerHTML = `
      <span>${label}${count}</span>
      <input type="number" placeholder="Score" min="0" max="100" step="0.01">
      <span>/100</span>
      <button type="button" class="btn btn-red btn-sm" aria-label="Remove">x</button>
    `;

    const input = item.querySelector('input');
    const removeBtn = item.querySelector('button');

    input.addEventListener('input', () => updateComponent(type));
    removeBtn.addEventListener('click', () => {
      item.remove();
      updateComponent(type);
    });

    container.appendChild(item);
    updateComponent(type);
  }

  function updateComponent(type) {
    const container = document.getElementById(type + 'Container');
    if (!container) return;

    const inputs = $$('input', container);

    let total = 0;
    let count = 0;
    for (const inp of inputs) {
      if (inp.value === '') continue;
      const v = clampNum(inp.value, 0, 100);
      total += v;
      count++;
    }

    const avg = count > 0 ? total / count : 0;
    document.getElementById(type + 'Total').innerText = avg.toFixed(2) + '%';

    // Sync fixed subject rows that correspond to these components.
    updateSubjectFromComponents();
  }

  function updateSubjectFromComponents() {
    const quizAvg = parseFloat(document.getElementById('quizTotal')?.innerText) || 0;
    const labAvg = parseFloat(document.getElementById('labTotal')?.innerText) || 0;
    const assignAvg = parseFloat(document.getElementById('assignTotal')?.innerText) || 0;

    const rows = $$('#gradeTable tbody tr');

    for (const row of rows) {
      const subjectName = row.children[0].childNodes[0].textContent.trim().toLowerCase();
      const input = row.querySelector('input.grade');
      if (!input) continue;

      let value = null;
      if (subjectName.includes('quiz')) value = quizAvg;
      else if (subjectName.includes('laboratory')) value = labAvg;
      else if (subjectName.includes('assignment')) value = assignAvg;

      if (value !== null) {
        input.value = value.toFixed(2);
        recalcRowEquiv(input);
      }
    }

    recalcAverage();
  }

  function getRowWeight(tr) {
    const nameCell = tr.children[0];
    const name = nameCell.childNodes[0].textContent.trim();

    // Match fixed subjects by key
    const fixed = FIXED_SUBJECTS.find((s) => name === s.key);
    if (fixed) return fixed.weight;

    // Custom subjects: equal share across whatever rows exist (fallback)
    // We normalize later by total weights of visible rows.
    return null;
  }

  function recalcRowEquiv(gradeInput) {
    const tr = gradeInput.closest('tr');
    if (!tr) return;

    const grade = clampNum(gradeInput.value === '' ? 0 : gradeInput.value, 0, 100);
    gradeInput.value = grade === 0 ? '' : String(grade);

    // Equivalent = grade * subjectWeight
    const weight = getRowWeight(tr);
    let equiv = 0;

    if (weight !== null) {
      equiv = grade * weight;
    } else {
      // Equal weight among custom rows (based on number of custom rows)
      const allRows = $$('#gradeTable tbody tr');
      const customRows = allRows.filter((r) => getRowWeight(r) === null);
      if (customRows.length > 0) {
        // assign remaining weight proportionally; for UI simplicity we distribute 0.30? no.
        // Instead keep original behavior: custom rows treated equally and averaged into average only.
        // Here: show grade contribution as grade/numRows.
        equiv = grade * (1 / allRows.length);
      }
    }

    tr.querySelector('.equiv').innerText = equiv.toFixed(2);
  }

  function recalcAverage() {
    const grades = $$('#gradeTable tbody input.grade');
    if (grades.length === 0) {
      $('#average').innerText = '0';
      return;
    }

    // Weighted average for fixed rows if present; otherwise fallback to simple mean.
    let fixedTotalWeight = 0;
    let fixedWeightedSum = 0;
    let fixedCountPresent = 0;

    const allRows = $$('#gradeTable tbody tr');

    for (const tr of allRows) {
      const input = tr.querySelector('input.grade');
      const name = tr.children[0].childNodes[0].textContent.trim();
      const grade = input ? (input.value === '' ? 0 : clampNum(input.value, 0, 100)) : 0;

      const fixed = FIXED_SUBJECTS.find((s) => s.key === name);
      if (!fixed) continue;

      fixedCountPresent++;
      fixedTotalWeight += fixed.weight;
      fixedWeightedSum += grade * fixed.weight;
    }

    let avg;
    if (fixedCountPresent > 0 && fixedTotalWeight > 0) {
      avg = fixedWeightedSum / fixedTotalWeight;
    } else {
      // Simple mean for custom-only setups
      const vals = grades
        .map((g) => (g.value === '' ? null : Number(g.value)))
        .filter((n) => typeof n === 'number' && !Number.isNaN(n));
      const total = vals.reduce((a, b) => a + b, 0);
      avg = vals.length ? total / vals.length : 0;
    }

    $('#average').innerText = avg.toFixed(2);
  }

  function recalcAll() {
    // Sync component-driven subjects first
    updateSubjectFromComponents();

    // Ensure all equiv values updated
    $$('#gradeTable tbody input.grade').forEach((inp) => recalcRowEquiv(inp));
    recalcAverage();
  }

  function addSubject() {
    const subject = prompt('Enter Subject Name:');
    if (!subject) return;

    const tbody = $('#gradeTable tbody');
    if (!tbody) return;

    const row = document.createElement('tr');
    row.innerHTML = `
      <td>${escapeHtml(subject)} <span class="weight">(custom)</span></td>
      <td><input type="number" class="grade" min="0" max="100" step="0.01"></td>
      <td class="equiv">0.00</td>
      <td>
        <button class="btn btn-yellow btn-sm" type="button" data-action="edit">Edit</button>
        <button class="btn btn-red btn-sm" type="button" data-action="delete">🗑️</button>

      </td>
    `;

    tbody.appendChild(row);
    // default equiv + average
    const input = row.querySelector('input.grade');
    input?.dispatchEvent(new Event('input', { bubbles: true }));
    recalcAverage();
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '<')
      .replaceAll('>', '>')
      .replaceAll('"', '"')
      .replaceAll("'", '&#039;');
  }

  function submitGrades() {
    const studentName = $('#studentName').value.trim();
    const section = $('#section').value.trim();
    const average = $('#average').innerText;

    if (!studentName) return alert('Please enter student name');
    if (!section) return alert('Please enter section');

    const currentDate = new Date();
    const formattedDate = currentDate.toLocaleDateString() + ' ' + currentDate.toLocaleTimeString();

    const record = {
      studentName,
      section,
      average,
      submissionDate: formattedDate,
      id: Date.now()
    };

    submittedRecords.push(record);
    saveRecords();
    renderRecords();
    resetForm();
    alert('Grades submitted successfully!');
  }

  function resetForm() {
    $('#studentName').value = '';
    $('#section').value = '';

    // keep component item rows as-is; only clear entered grades.
    $$('#gradeTable tbody input.grade').forEach((g) => {
      g.value = '';
    });

    $$('#gradeTable tbody .equiv').forEach((e) => {
      e.innerText = '0.00';
    });

    $('#average').innerText = '0';
  }

  function renderRecords() {
    const recordsBody = $('#recordsBody');
    if (!recordsBody) return;

    if (submittedRecords.length === 0) {
      recordsBody.innerHTML = '<tr><td colspan="5" class="no-records">No records submitted yet</td></tr>';
      return;
    }

    recordsBody.innerHTML = submittedRecords
      .slice()
      .reverse()
      .map((record) => {
        return `
          <tr>
            <td>${escapeHtml(record.studentName)}</td>
            <td>${escapeHtml(record.section)}</td>
            <td>${escapeHtml(record.average)}</td>
            <td>${escapeHtml(record.submissionDate)}</td>
            <td>
              <button class="btn btn-red btn-sm" type="button" data-record-id="${record.id}" aria-label="Delete record">🗑️</button>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function saveRecords() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(submittedRecords));
    } catch (e) {
      // ignore
    }
  }

  function loadRecords() {
    try {
      const raw = localStorage.getItem(storageKey);
      submittedRecords = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(submittedRecords)) submittedRecords = [];
    } catch (e) {
      submittedRecords = [];
    }
  }

  window.addEventListener('DOMContentLoaded', init);
})();

