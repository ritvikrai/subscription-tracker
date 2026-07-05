// Initialize PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

// State
let uploadedFiles = [];
let allTransactions = [];
let identifiedSubscriptions = [];
let burnRateChart = null;
let categoryChart = null;

// DOM Elements
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const uploadedFilesContainer = document.getElementById('uploadedFiles');
const analyzeBtn = document.getElementById('analyzeBtn');
const resultsSection = document.getElementById('resultsSection');
const loadingOverlay = document.getElementById('loadingOverlay');
const loadingText = document.getElementById('loadingText');
const apiKeyInput = document.getElementById('apiKey');

// Load saved API key
apiKeyInput.value = localStorage.getItem('openai_api_key') || '';
apiKeyInput.addEventListener('change', () => {
    localStorage.setItem('openai_api_key', apiKeyInput.value);
});

// Drag and Drop handlers
dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
});

dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('drag-over');
});

dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    handleFiles(e.dataTransfer.files);
});

dropZone.addEventListener('click', () => {
    fileInput.click();
});

fileInput.addEventListener('change', (e) => {
    handleFiles(e.target.files);
});

function handleFiles(files) {
    for (const file of files) {
        if (file.type === 'application/pdf') {
            if (!uploadedFiles.find(f => f.name === file.name)) {
                uploadedFiles.push(file);
            }
        }
    }
    renderUploadedFiles();
    updateAnalyzeButton();
}

function renderUploadedFiles() {
    uploadedFilesContainer.innerHTML = uploadedFiles.map((file, index) => `
        <div class="file-chip">
            📄 ${escapeHtml(file.name)}
            <button onclick="removeFile(${index})">&times;</button>
        </div>
    `).join('');
}

function removeFile(index) {
    uploadedFiles.splice(index, 1);
    renderUploadedFiles();
    updateAnalyzeButton();
}

function updateAnalyzeButton() {
    analyzeBtn.disabled = uploadedFiles.length === 0 || !apiKeyInput.value;
}

apiKeyInput.addEventListener('input', updateAnalyzeButton);

// Tab switching
document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        document.getElementById(tab.dataset.tab).classList.add('active');
    });
});

// Main analyze function
analyzeBtn.addEventListener('click', async () => {
    if (!apiKeyInput.value) {
        alert('Please enter your OpenAI API key');
        return;
    }

    showLoading('Extracting text from PDFs...');
    
    try {
        // Extract text from all PDFs
        const allText = [];
        for (let i = 0; i < uploadedFiles.length; i++) {
            setLoadingText(`Extracting text from PDF ${i + 1} of ${uploadedFiles.length}...`);
            const text = await extractTextFromPDF(uploadedFiles[i]);
            allText.push({ filename: uploadedFiles[i].name, text });
        }

        // Parse transactions using LLM
        setLoadingText('Analyzing transactions with AI...');
        allTransactions = await parseTransactionsWithLLM(allText);

        // Identify subscriptions
        setLoadingText('Identifying recurring subscriptions...');
        identifiedSubscriptions = await identifySubscriptionsWithLLM(allTransactions);

        // Render results
        renderResults();
        resultsSection.hidden = false;
        hideLoading();
    } catch (error) {
        console.error('Error:', error);
        alert(`Error: ${error.message}`);
        hideLoading();
    }
});

async function extractTextFromPDF(file) {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let fullText = '';

    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const pageText = textContent.items.map(item => item.str).join(' ');
        fullText += pageText + '\n';
    }

    return fullText;
}

async function parseTransactionsWithLLM(pdfTexts) {
    const prompt = `You are a financial data extraction expert. Extract all transactions from the following credit card statement text(s).

For each transaction, identify:
- date: The transaction date (format: YYYY-MM-DD)
- description: The merchant/vendor name (clean it up, remove transaction codes)
- amount: The amount (as a positive number for charges)
- category: Categorize as one of: Subscription, Food & Dining, Shopping, Transportation, Entertainment, Utilities, Healthcare, Travel, Other

Return ONLY a valid JSON array of transactions. Example format:
[
  {"date": "2024-01-15", "description": "Netflix", "amount": 15.99, "category": "Subscription"},
  {"date": "2024-01-16", "description": "Uber", "amount": 23.50, "category": "Transportation"}
]

Statement text(s):
${pdfTexts.map(p => `--- ${p.filename} ---\n${p.text}`).join('\n\n')}

Return ONLY the JSON array, no other text.`;

    const response = await callOpenAI(prompt);
    
    try {
        // Try to extract JSON from the response
        let jsonStr = response;
        const jsonMatch = response.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
            jsonStr = jsonMatch[0];
        }
        return JSON.parse(jsonStr);
    } catch (e) {
        console.error('Failed to parse transactions:', e);
        console.log('Raw response:', response);
        return [];
    }
}

async function identifySubscriptionsWithLLM(transactions) {
    if (transactions.length === 0) {
        return [];
    }

    const prompt = `You are a subscription detection expert. Analyze these transactions and identify recurring subscriptions/memberships.

Look for:
- Services that appear monthly or at regular intervals
- Known subscription services (streaming, software, memberships, etc.)
- Similar amounts charged repeatedly

Transactions:
${JSON.stringify(transactions, null, 2)}

For each identified subscription, return:
- name: Clean service name
- monthlyAmount: The monthly cost (if yearly, divide by 12)
- frequency: "monthly", "yearly", or "weekly"
- category: Type of subscription (Streaming, Software, Music, Gaming, News, Fitness, Cloud Storage, Other)
- confidence: "high", "medium", or "low"

Return ONLY a valid JSON array. Example:
[
  {"name": "Netflix", "monthlyAmount": 15.99, "frequency": "monthly", "category": "Streaming", "confidence": "high"},
  {"name": "Spotify", "monthlyAmount": 9.99, "frequency": "monthly", "category": "Music", "confidence": "high"}
]

Return ONLY the JSON array, no other text.`;

    const response = await callOpenAI(prompt);
    
    try {
        let jsonStr = response;
        const jsonMatch = response.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
            jsonStr = jsonMatch[0];
        }
        return JSON.parse(jsonStr);
    } catch (e) {
        console.error('Failed to parse subscriptions:', e);
        return [];
    }
}

async function callOpenAI(prompt) {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKeyInput.value}`
        },
        body: JSON.stringify({
            model: 'gpt-4o',
            messages: [
                {
                    role: 'system',
                    content: 'You are a helpful financial data extraction assistant. Always return valid JSON when asked.'
                },
                {
                    role: 'user',
                    content: prompt
                }
            ],
            temperature: 0.1,
            max_tokens: 4000
        })
    });

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error?.message || 'OpenAI API error');
    }

    const data = await response.json();
    return data.choices[0].message.content;
}

function renderResults() {
    renderSubscriptions();
    renderBurnRateChart();
    renderCategoryChart();
    renderTransactionsTable();
}

function renderSubscriptions() {
    const totalMonthly = identifiedSubscriptions.reduce((sum, s) => sum + s.monthlyAmount, 0);
    const totalYearly = totalMonthly * 12;

    document.getElementById('totalMonthly').textContent = `$${totalMonthly.toFixed(2)}`;
    document.getElementById('totalYearly').textContent = `$${totalYearly.toFixed(2)}`;
    document.getElementById('subCount').textContent = identifiedSubscriptions.length;

    const listContainer = document.getElementById('subscriptionsList');
    
    if (identifiedSubscriptions.length === 0) {
        listContainer.innerHTML = '<p style="text-align: center; color: var(--text-secondary);">No subscriptions identified. Try uploading more statements.</p>';
        return;
    }

    listContainer.innerHTML = identifiedSubscriptions
        .sort((a, b) => b.monthlyAmount - a.monthlyAmount)
        .map(sub => {
            const cancelSearchQuery = encodeURIComponent(`${sub.name} cancel subscription`);
            const cancelUrl = `https://www.google.com/search?q=${cancelSearchQuery}`;
            
            return `
                <div class="subscription-card">
                    <div class="subscription-info">
                        <h3>${escapeHtml(sub.name)}</h3>
                        <span class="frequency">${capitalizeFirst(sub.frequency)} • ${sub.confidence} confidence</span>
                        <span class="category">${escapeHtml(sub.category)}</span>
                    </div>
                    <div class="subscription-price">
                        $${sub.monthlyAmount.toFixed(2)}/mo
                    </div>
                    <a href="${cancelUrl}" target="_blank" class="cancel-link">
                        Cancel
                    </a>
                </div>
            `;
        }).join('');
}

function renderBurnRateChart() {
    // Group transactions by month
    const monthlyTotals = {};
    const subscriptionTotals = {};

    allTransactions.forEach(t => {
        const month = t.date.substring(0, 7); // YYYY-MM
        if (!monthlyTotals[month]) {
            monthlyTotals[month] = 0;
            subscriptionTotals[month] = 0;
        }
        monthlyTotals[month] += t.amount;
        if (t.category === 'Subscription') {
            subscriptionTotals[month] += t.amount;
        }
    });

    const months = Object.keys(monthlyTotals).sort();
    const totalData = months.map(m => monthlyTotals[m]);
    const subData = months.map(m => subscriptionTotals[m]);

    const ctx = document.getElementById('burnRateChart').getContext('2d');
    
    if (burnRateChart) {
        burnRateChart.destroy();
    }

    burnRateChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: months.map(m => {
                const [year, month] = m.split('-');
                return new Date(year, month - 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
            }),
            datasets: [
                {
                    label: 'Total Spending',
                    data: totalData,
                    backgroundColor: 'rgba(99, 102, 241, 0.7)',
                    borderColor: 'rgb(99, 102, 241)',
                    borderWidth: 1
                },
                {
                    label: 'Subscriptions',
                    data: subData,
                    backgroundColor: 'rgba(239, 68, 68, 0.7)',
                    borderColor: 'rgb(239, 68, 68)',
                    borderWidth: 1
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                title: {
                    display: true,
                    text: 'Monthly Burn Rate',
                    color: '#f1f5f9',
                    font: { size: 16 }
                },
                legend: {
                    labels: { color: '#94a3b8' }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        color: '#94a3b8',
                        callback: value => '$' + value
                    },
                    grid: { color: 'rgba(71, 85, 105, 0.5)' }
                },
                x: {
                    ticks: { color: '#94a3b8' },
                    grid: { color: 'rgba(71, 85, 105, 0.5)' }
                }
            }
        }
    });
}

function renderCategoryChart() {
    // Group by category
    const categoryTotals = {};
    allTransactions.forEach(t => {
        if (!categoryTotals[t.category]) {
            categoryTotals[t.category] = 0;
        }
        categoryTotals[t.category] += t.amount;
    });

    const categories = Object.keys(categoryTotals);
    const amounts = categories.map(c => categoryTotals[c]);

    const colors = [
        '#6366f1', '#a855f7', '#ec4899', '#ef4444', '#f59e0b',
        '#22c55e', '#14b8a6', '#06b6d4', '#3b82f6', '#8b5cf6'
    ];

    const ctx = document.getElementById('categoryChart').getContext('2d');
    
    if (categoryChart) {
        categoryChart.destroy();
    }

    categoryChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: categories,
            datasets: [{
                data: amounts,
                backgroundColor: colors.slice(0, categories.length),
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                title: {
                    display: true,
                    text: 'Spending by Category',
                    color: '#f1f5f9',
                    font: { size: 16 }
                },
                legend: {
                    position: 'right',
                    labels: { 
                        color: '#94a3b8',
                        padding: 15
                    }
                },
                tooltip: {
                    callbacks: {
                        label: (context) => {
                            const total = amounts.reduce((a, b) => a + b, 0);
                            const percentage = ((context.raw / total) * 100).toFixed(1);
                            return `${context.label}: $${context.raw.toFixed(2)} (${percentage}%)`;
                        }
                    }
                }
            }
        }
    });
}

function renderTransactionsTable() {
    const tbody = document.querySelector('#transactionsTable tbody');
    
    if (allTransactions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align: center;">No transactions found</td></tr>';
        return;
    }

    tbody.innerHTML = allTransactions
        .sort((a, b) => new Date(b.date) - new Date(a.date))
        .map(t => `
            <tr>
                <td>${escapeHtml(t.date)}</td>
                <td>${escapeHtml(t.description)}</td>
                <td>$${t.amount.toFixed(2)}</td>
                <td>${escapeHtml(t.category)}</td>
            </tr>
        `).join('');
}

// Utility functions
function showLoading(text) {
    loadingText.textContent = text;
    loadingOverlay.hidden = false;
}

function setLoadingText(text) {
    loadingText.textContent = text;
}

function hideLoading() {
    loadingOverlay.hidden = true;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function capitalizeFirst(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
}

// Demo mode for testing without API
window.loadDemoData = function() {
    allTransactions = [
        { date: '2026-01-15', description: 'Netflix', amount: 15.99, category: 'Subscription' },
        { date: '2026-01-14', description: 'Spotify Premium', amount: 10.99, category: 'Subscription' },
        { date: '2026-01-12', description: 'Amazon Prime', amount: 14.99, category: 'Subscription' },
        { date: '2026-01-10', description: 'Adobe Creative Cloud', amount: 54.99, category: 'Subscription' },
        { date: '2026-01-08', description: 'Uber Eats', amount: 45.23, category: 'Food & Dining' },
        { date: '2026-01-05', description: 'ChatGPT Plus', amount: 20.00, category: 'Subscription' },
        { date: '2026-01-03', description: 'GitHub Pro', amount: 4.00, category: 'Subscription' },
        { date: '2025-12-15', description: 'Netflix', amount: 15.99, category: 'Subscription' },
        { date: '2025-12-14', description: 'Spotify Premium', amount: 10.99, category: 'Subscription' },
        { date: '2025-12-10', description: 'Adobe Creative Cloud', amount: 54.99, category: 'Subscription' },
        { date: '2025-12-08', description: 'DoorDash', amount: 32.50, category: 'Food & Dining' },
        { date: '2025-12-05', description: 'ChatGPT Plus', amount: 20.00, category: 'Subscription' },
        { date: '2025-11-15', description: 'Netflix', amount: 15.99, category: 'Subscription' },
        { date: '2025-11-14', description: 'Spotify Premium', amount: 10.99, category: 'Subscription' },
        { date: '2025-11-10', description: 'Adobe Creative Cloud', amount: 54.99, category: 'Subscription' },
    ];

    identifiedSubscriptions = [
        { name: 'Netflix', monthlyAmount: 15.99, frequency: 'monthly', category: 'Streaming', confidence: 'high' },
        { name: 'Spotify Premium', monthlyAmount: 10.99, frequency: 'monthly', category: 'Music', confidence: 'high' },
        { name: 'Amazon Prime', monthlyAmount: 14.99, frequency: 'monthly', category: 'Shopping', confidence: 'high' },
        { name: 'Adobe Creative Cloud', monthlyAmount: 54.99, frequency: 'monthly', category: 'Software', confidence: 'high' },
        { name: 'ChatGPT Plus', monthlyAmount: 20.00, frequency: 'monthly', category: 'Software', confidence: 'high' },
        { name: 'GitHub Pro', monthlyAmount: 4.00, frequency: 'monthly', category: 'Software', confidence: 'high' },
    ];

    renderResults();
    resultsSection.hidden = false;
};

console.log('Subscription Tracker loaded. Run loadDemoData() in console to test with sample data.');
