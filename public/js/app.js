// State
let expenses = []; // holds current page ONLY
let globalStats = { 
    balances: { totalAmount: 0, totalIncome: 0, totalExpense: 0 },
    categories: [],
    trends: [],
    currentMonthExpense: 0
};
let currentPage = { 'Personal': 1, 'Savings': 1 };
let totalPages = { 'Personal': 1, 'Savings': 1 };
let expenseChartInstance = null;
let trendChartInstance = null;
let currentFilter = {
    'Personal': 'all',
    'Savings': 'all'
};

// Which tracker we are currently looking at based on the Active Sidebar Tab
let activeTracker = 'Personal'; 

// DOM Elements
const dashboardPersonalLink = document.querySelector('[data-view="dashboard-personal"]');
const dashboardSavingsLink = document.querySelector('[data-view="dashboard-savings"]');
const addExpenseLink = document.querySelector('[data-view="add-expense"]');
const reportsLink = document.querySelector('[data-view="reports"]');
const settingsLink = document.querySelector('[data-view="settings"]');

const dashboardPersonalView = document.getElementById('dashboard-personal');
const dashboardSavingsView = document.getElementById('dashboard-savings');
const addExpenseView = document.getElementById('add-expense');
const reportsView = document.getElementById('reports');
const settingsView = document.getElementById('settings');

const navItems = document.querySelectorAll('.nav-item');
const viewSections = document.querySelectorAll('.view-section');

// Will dynamically query these based on Active Tracker now:
// balanceEl, incomeEl, expenseEl, transactionList, emptyState, etc.
const transactionForm = document.getElementById('transaction-form');

const themeSwitch = document.getElementById('theme-switch');
const body = document.body;
const dateDisplayPersonal = document.getElementById('current-date-personal');
const dateDisplaySavings = document.getElementById('current-date-savings');
const dateFilterPersonal = document.getElementById('date-filter-personal');
const dateFilterSavings = document.getElementById('date-filter-savings');
const exportCsvBtn = document.getElementById('export-csv-btn');
const budgetInput = document.getElementById('budget-input');
const saveBudgetBtn = document.getElementById('save-budget-btn');

// Initialization
function init() {
    // Auth Check
    const token = localStorage.getItem('token');
    if (!token) {
        window.location.href = '/login.html';
        return;
    }

    // Set Username
    const username = localStorage.getItem('username');
    const nameInput = document.querySelector('#settings input[type="text"]');
    if (nameInput) nameInput.value = username || 'User';

    // Add Logout Button
    setupLogout();

    setDate();
    setupEventListeners();
    fetchExpenses();
}

function setupLogout() {
    const headerLeft = document.querySelector('.header-left');
    if (!headerLeft || document.getElementById('logout-btn')) return;

    const logoutBtn = document.createElement('button');
    logoutBtn.id = 'logout-btn';
    logoutBtn.className = 'btn-text';
    logoutBtn.innerHTML = '<span class="material-icons-outlined" style="font-size: 1.2rem; margin-right: 0.2rem; vertical-align: middle;">logout</span> Logout';
    logoutBtn.style.color = 'var(--text-secondary)';
    logoutBtn.style.marginTop = '0.5rem';

    logoutBtn.addEventListener('click', () => {
        localStorage.removeItem('token');
        localStorage.removeItem('username');
        window.location.href = '/login.html';
    });

    headerLeft.appendChild(logoutBtn);
}

// Fetch Expenses & Stats from API
async function fetchExpenses() {
    const token = localStorage.getItem('token');
    if (!token) return;

    try {
        const page = currentPage[activeTracker];
        const filterVal = currentFilter[activeTracker];

        // Fetch paginated expenses
        const expRes = await fetch(`/api/expenses?trackerType=${activeTracker}&filter=${filterVal}&page=${page}&limit=5`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const expData = await expRes.json();

        // Fetch aggregated stats
        const statsRes = await fetch(`/api/expenses/stats?trackerType=${activeTracker}&filter=${filterVal}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const statsData = await statsRes.json();

        if (expData.success && statsData.success) {
            expenses = expData.data;
            totalPages[activeTracker] = expData.pagination.pages || 1;
            globalStats = statsData.data;
            updateUI();
        }
    } catch (error) {
        console.error('Error fetching data:', error);
    }
}

// Add Expense via API
async function addExpense(e) {
    e.preventDefault();

    const title = document.getElementById('title').value;
    const amount = document.getElementById('amount').value;
    const category = document.getElementById('category').value;
    const trackerType = document.getElementById('trackerType').value;

    const token = localStorage.getItem('token');
    if (!title || !amount || !category || !token) return;

    try {
        const res = await fetch('/api/expenses', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ title, amount, category, trackerType })
        });

        const data = await res.json();

        if (data.success) {
            transactionForm.reset();
            // Switch back to the dashboard matching the new transaction
            activeTracker = trackerType;
            currentPage[activeTracker] = 1;
            switchView(`dashboard-${activeTracker.toLowerCase()}`);
            fetchExpenses();
        }
    } catch (error) {
        console.error('Error adding transaction:', error);
    }
}

// Delete Expense via API
async function deleteExpense(id) {
    const token = localStorage.getItem('token');
    if (!token) return;

    try {
        const res = await fetch(`/api/expenses/${id}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        const data = await res.json();

        if (data.success) {
            fetchExpenses();
        }
    } catch (error) {
        console.error('Error deleting transaction:', error);
    }
}

// Update DOM elements (Cards, Table, Chart)
function updateUI() {
    // Determine active elements
    const suffix = activeTracker.toLowerCase(); // 'personal' or 'savings'
    
    const balanceEl = document.getElementById(`total-balance-${suffix}`);
    const incomeEl = document.getElementById(`total-income-${suffix}`);
    const expenseEl = document.getElementById(`total-expense-${suffix}`);
    const transactionList = document.getElementById(`transaction-list-${suffix}`);
    const emptyState = document.getElementById(`empty-state-${suffix}`);

    if (!balanceEl) return; // Prevent errors if on different views

    // 1. Calculate Balances from Backend Stats
    const { totalAmount, totalIncome, totalExpense } = globalStats.balances;

    balanceEl.innerText = `₹${totalAmount.toFixed(2)}`;
    incomeEl.innerText = `₹${totalIncome.toFixed(2)}`;
    expenseEl.innerText = `₹${Math.abs(totalExpense).toFixed(2)}`;

    // 2. Render Table from CURRENT PAGE expenses
    transactionList.innerHTML = '';
    if (expenses.length === 0) {
        emptyState.classList.remove('hidden');
        document.querySelector(`#dashboard-${suffix} .transaction-table`).style.display = 'none';
        document.getElementById(`pagination-controls-${suffix}`).style.display = 'none';
    } else {
        emptyState.classList.add('hidden');
        document.querySelector(`#dashboard-${suffix} .transaction-table`).style.display = 'table';
        document.getElementById(`pagination-controls-${suffix}`).style.display = 'flex';

        expenses.forEach(expense => {
            const tr = document.createElement('tr');

            // Format Date
            const date = new Date(expense.date).toLocaleDateString('en-US', {
                month: 'short', day: 'numeric', year: 'numeric'
            });

            // Is Income or Expense?
            const isIncome = expense.amount > 0;
            const sign = isIncome ? '+' : '-';
            const amountClass = isIncome ? 'positive' : 'negative';
            
            // NOTE: We don't need to show 'Personal / Savings' badge in table since they are already separated.
            tr.innerHTML = `
                <td><strong>${expense.title}</strong></td>
                <td><span class="badge ${expense.category}">${expense.category}</span></td>
                <td style="color: var(--text-secondary);">${date}</td>
                <td class="amount ${amountClass}">${sign}₹${Math.abs(expense.amount).toFixed(2)}</td>
                <td>
                    <button class="delete-btn" onclick="deleteExpense('${expense._id}')">
                        <span class="material-icons-outlined">delete</span>
                    </button>
                </td>
            `;
            transactionList.appendChild(tr);
        });
    }

    // 2.5 Update Pagination UI
    const prevBtn = document.getElementById(`prev-page-${suffix}`);
    const nextBtn = document.getElementById(`next-page-${suffix}`);
    const pageInfo = document.getElementById(`page-info-${suffix}`);
    if(prevBtn && nextBtn && pageInfo) {
        const cur = currentPage[activeTracker];
        const tot = totalPages[activeTracker];
        pageInfo.innerText = `Page ${cur} of ${tot}`;
        prevBtn.disabled = cur <= 1;
        nextBtn.disabled = cur >= tot;
    }

    // 3. Update Chart
    updateChart();

    // 4. Update Reports Table
    updateReports();

    // 5. Update Budget Progress
    updateBudgetProgress();
}

function applyFilters() {
    // Reset page to 1 on filter trigger. Data filtering is handled by backend.
    currentPage[activeTracker] = 1;
    fetchExpenses();
}

function updateBudgetProgress() {
    const suffix = activeTracker.toLowerCase();
    const budget = parseFloat(localStorage.getItem(`monthlyBudget_${suffix}`)) || 0;
    const progressEl = document.getElementById(`budget-progress-${suffix}`);
    const textEl = document.getElementById(`budget-text-${suffix}`);

    if (!progressEl || !textEl) return;

    if (budget === 0) {
        textEl.innerText = "No Budget Set";
        progressEl.style.width = "0%";
        return;
    }

    // Uses the unconditionally calculated current month total from backend
    const currentMonthExpenses = globalStats.currentMonthExpense || 0;

    textEl.innerText = `₹${currentMonthExpenses.toFixed(0)} / ₹${budget}`;

    let percentage = (currentMonthExpenses / budget) * 100;
    if (percentage > 100) percentage = 100;

    progressEl.style.width = `${percentage}%`;

    // Change color based on threshold
    if (percentage >= 90) {
        progressEl.style.backgroundColor = 'var(--danger)';
    } else if (percentage >= 75) {
        progressEl.style.backgroundColor = 'var(--warning)';
    } else {
        progressEl.style.backgroundColor = 'var(--primary)';
    }
}

function updateReports() {
    const reportList = document.getElementById('category-report-list');
    if (!reportList) return;

    reportList.innerHTML = '';

    // Data provided by backend /stats
    const entries = globalStats.categories || [];

    if (entries.length === 0) {
        reportList.innerHTML = '<tr><td colspan="2" style="text-align: center; color: var(--text-secondary); padding: 2rem;">No expenses to report.</td></tr>';
        return;
    }

    entries.forEach(cat => {
        const category = cat._id;
        const total = cat.total;
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><span class="badge ${category}">${category}</span></td>
            <td class="amount negative">-₹${total.toFixed(2)}</td>
        `;
        reportList.appendChild(tr);
    });
}

// Setup Chart.js
function updateChart() {
    const suffix = activeTracker.toLowerCase();
    const canvas = document.getElementById(`expenseChart-${suffix}`);
    if (!canvas) return; // Prevent errors if on different views
    const ctx = canvas.getContext('2d');

    // Aggregate Data from Backend
    const labels = globalStats.categories.map(c => c._id);
    const data = globalStats.categories.map(c => c.total);

    // Modern Colors matching design system
    const bgColors = [
        'rgba(107, 78, 230, 0.8)', // Primary
        'rgba(238, 93, 80, 0.8)',  // Danger/Rent
        'rgba(5, 205, 153, 0.8)',  // Success/Food
        'rgba(246, 173, 85, 0.8)', // Warning/Shopping
        'rgba(163, 174, 208, 0.8)' // Secondary/Other
    ];

    // CSS Variable for text color
    const rootStyle = getComputedStyle(document.body);
    const textColor = rootStyle.getPropertyValue('--text-primary').trim();

    if (expenseChartInstance) {
        expenseChartInstance.destroy();
    }

    if (data.length === 0) {
        // Show empty chart if no expenses
        expenseChartInstance = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['No Expenses'],
                datasets: [{
                    data: [1],
                    backgroundColor: ['rgba(163, 174, 208, 0.2)'],
                    borderWidth: 0
                }]
            },
            options: { cutout: '70%', plugins: { legend: { display: false } } }
        });
        
        // Ensure Trend Chart is updated and cleared
        updateLineChart(bgColors[0], textColor, suffix);
        return;
    }

    expenseChartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: bgColors.slice(0, Math.max(data.length, bgColors.length)),
                borderWidth: 0,
                hoverOffset: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '70%',
            plugins: {
                legend: {
                    position: 'right',
                    labels: {
                        color: textColor,
                        padding: 20,
                        font: { family: "'Outfit', sans-serif", size: 12 }
                    }
                }
            }
        }
    });

    // Update Line Chart for Trends
    updateLineChart(bgColors[0], textColor, suffix);
}

function updateLineChart(primaryColor, textColor, suffix) {
    const canvas = document.getElementById(`trendChart-${suffix}`);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    if (trendChartInstance) {
        trendChartInstance.destroy();
    }

    // Backend provides chronological trend array
    const labels = globalStats.trends.map(t => new Date(t._id).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
    const data = globalStats.trends.map(t => t.total);

    if (data.length === 0) {
        return; // Skip if no data
    }

    trendChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Daily Expenses',
                data: data,
                borderColor: primaryColor,
                backgroundColor: primaryColor.replace('.8)', '.1)'),
                borderWidth: 3,
                fill: true,
                tension: 0.4,
                pointBackgroundColor: primaryColor,
                pointRadius: 4,
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: { color: 'rgba(200, 200, 200, 0.1)' },
                    ticks: { color: textColor }
                },
                x: {
                    grid: { display: false },
                    ticks: { color: textColor }
                }
            }
        }
    });
}

// Event Listeners
function setupEventListeners() {
    // Navigation
    navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const view = item.getAttribute('data-view');
            switchView(view);
        });
    });

    // Form Submit
    transactionForm.addEventListener('submit', addExpense);

    // Theme Toggle
    themeSwitch.addEventListener('change', () => {
        if (themeSwitch.checked) {
            body.classList.add('dark-mode');
        } else {
            body.classList.remove('dark-mode');
        }
        // Force chart re-render for text colors
        if (filteredExpenses.length > 0) updateChart();
    });

    // Date Filter Logic Personal
    if (dateFilterPersonal) {
        dateFilterPersonal.addEventListener('change', (e) => {
            currentFilter['Personal'] = e.target.value;
            if (activeTracker === 'Personal') applyFilters();
        });
    }

    // Date Filter Logic Savings
    if (dateFilterSavings) {
        dateFilterSavings.addEventListener('change', (e) => {
            currentFilter['Savings'] = e.target.value;
            if (activeTracker === 'Savings') applyFilters();
        });
    }

    // Chart Tabs Logic
    const setups = ['personal', 'savings'];
    setups.forEach(suffix => {
        const tabLine = document.getElementById(`chart-tab-line-${suffix}`);
        const tabDoughnut = document.getElementById(`chart-tab-doughnut-${suffix}`);
        const containerLine = document.getElementById(`line-container-${suffix}`);
        const containerDoughnut = document.getElementById(`doughnut-container-${suffix}`);

        if (tabLine && tabDoughnut) {
            tabLine.addEventListener('click', () => {
                tabLine.style.color = 'var(--primary)';
                tabLine.style.textDecoration = 'underline';
                tabLine.style.fontWeight = '700';

                tabDoughnut.style.color = 'var(--text-secondary)';
                tabDoughnut.style.textDecoration = 'none';
                tabDoughnut.style.fontWeight = '500';

                containerLine.style.display = 'block';
                containerDoughnut.style.display = 'none';
                if (filteredExpenses.length > 0) updateChart(); // Re-render to fit width
            });

            tabDoughnut.addEventListener('click', () => {
                tabDoughnut.style.color = 'var(--primary)';
                tabDoughnut.style.textDecoration = 'underline';
                tabDoughnut.style.fontWeight = '700';

                tabLine.style.color = 'var(--text-secondary)';
                tabLine.style.textDecoration = 'none';
                tabLine.style.fontWeight = '500';

                containerDoughnut.style.display = 'block';
                containerLine.style.display = 'none';
                if (filteredExpenses.length > 0) updateChart();
            });
        }
    });

    // CSV Export
    if (exportCsvBtn) {
        exportCsvBtn.addEventListener('click', () => {
            // NOTE: Export will export ALL data across both trackers currently
            if (expenses.length === 0) return alert('No data to export.');

            // CSV Header
            let csvContent = "data:text/csv;charset=utf-8,";
            csvContent += "Date,Title,Tracker,Category,Amount\n";

            // CSV Rows
            expenses.forEach(exp => {
                const date = new Date(exp.date).toLocaleDateString('en-US');
                const safeTitle = exp.title.replace(/"/g, '""');
                csvContent += `"${date}","${safeTitle}","${exp.trackerType || 'Personal'}","${exp.category}","${exp.amount}"\n`;
            });

            // Trigger download
            const encodedUri = encodeURI(csvContent);
            const link = document.createElement("a");
            link.setAttribute("href", encodedUri);
            link.setAttribute("download", `expenses_report_${new Date().toISOString().split('T')[0]}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        });
    }

    // CSV Import
    const csvFileInput = document.getElementById('csv-file-input');
    if (csvFileInput) {
        csvFileInput.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const formData = new FormData();
            formData.append('file', file);

            const token = localStorage.getItem('token');
            if (!token) return;

            const importBtn = document.getElementById('import-csv-btn');
            const originalText = importBtn.innerHTML;
            importBtn.innerHTML = '<span class="material-icons-outlined" style="font-size: 1.2rem;">hourglass_empty</span> Uploading...';
            importBtn.disabled = true;

            try {
                const res = await fetch('/api/expenses/upload', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${token}`
                    },
                    body: formData
                });

                const data = await res.json();
                
                if (data.success) {
                    alert(data.message);
                    currentPage[activeTracker] = 1;
                    fetchExpenses(); // Refresh the current view
                } else {
                    alert('Error: ' + data.error);
                }
            } catch (error) {
                console.error('Error uploading CSV:', error);
                alert('Upload failed.');
            } finally {
                importBtn.innerHTML = originalText;
                importBtn.disabled = false;
                csvFileInput.value = ''; // Reset input so same file can be selected again
            }
        });
    }

    // Budget Saving (NOTE: Shared budget between trackers per user request, can separate in future)
    if (saveBudgetBtn && budgetInput) {
        // Init input value from storage
        const currentScore = localStorage.getItem(`monthlyBudget_personal`); // Defaulting to pull personal
        if (currentScore) budgetInput.value = currentScore;

        saveBudgetBtn.addEventListener('click', () => {
            const val = parseFloat(budgetInput.value);
            if (!isNaN(val) && val >= 0) {
                // Apply same goal to both for now to avoid creating two settings forms
                localStorage.setItem('monthlyBudget_personal', val);
                localStorage.setItem('monthlyBudget_savings', val);
                updateBudgetProgress();
                saveBudgetBtn.innerText = 'Saved!';
                setTimeout(() => { saveBudgetBtn.innerText = 'Save Budget'; }, 2000);
            }
        });
    }

    // Wipe Data
    const wipeBtn = document.getElementById('wipe-data-btn');
    if (wipeBtn) {
        wipeBtn.addEventListener('click', async () => {
            if (confirm('Are you sure you want to permanently delete all transactions?')) {
                // Simple loop deletion to avoid needing new backend routes
                wipeBtn.innerText = 'Deleting...';
                wipeBtn.disabled = true;
                const token = localStorage.getItem('token');
                for (const exp of [...expenses]) {
                    await fetch(`/api/expenses/${exp._id}`, {
                        method: 'DELETE',
                        headers: {
                            'Authorization': `Bearer ${token}`
                        }
                    });
                }
                expenses = [];
                updateUI();
                switchView(`dashboard-${activeTracker.toLowerCase()}`);
                wipeBtn.innerText = 'Wipe All Data';
                wipeBtn.disabled = false;
            }
        });
    }
}

// View Switcher logic
function switchView(viewId) {
    // Update active nav item
    navItems.forEach(item => {
        item.classList.remove('active');
        if (item.getAttribute('data-view') === viewId) {
            item.classList.add('active');
        }
    });

    // Update active section
    viewSections.forEach(section => {
        section.classList.remove('active');
    });
    
    const targetSection = document.getElementById(viewId);
    if(targetSection) targetSection.classList.add('active');

    // Handle Tracker State updates
    if (viewId === 'dashboard-personal') {
        activeTracker = 'Personal';
        applyFilters();
    } else if (viewId === 'dashboard-savings') {
        activeTracker = 'Savings';
        applyFilters();
    }
}

// Helper: Set Date
function setDate() {
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    const dateStr = new Date().toLocaleDateString('en-US', options);
    if (dateDisplayPersonal) dateDisplayPersonal.innerHTML = dateStr;
    if (dateDisplaySavings) dateDisplaySavings.innerHTML = dateStr;
}

// Run!
init();