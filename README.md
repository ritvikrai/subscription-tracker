# 📊 Subscription Tracker

A web app that analyzes your credit card PDF statements to identify recurring subscriptions, calculate your monthly burn rate, and help you cancel unwanted services.

## Features

- **Drag & Drop PDF Upload**: Simply drag your credit card statements onto the page
- **AI-Powered Analysis**: Uses OpenAI's GPT-4 to intelligently parse transactions and identify recurring subscriptions
- **Subscription Detection**: Automatically identifies services like Netflix, Spotify, Adobe, etc.
- **Cancel Links**: One-click Google search for cancellation pages
- **Burn Rate Visualization**: Beautiful charts showing your monthly spending trends
- **Category Breakdown**: See where your money is going with spending categories

## Getting Started

### Prerequisites

- An OpenAI API key (get one at https://platform.openai.com/api-keys)
- A modern web browser
- Your credit card statements in PDF format

### Running the App

**Option 1: Using Python (recommended)**
```bash
cd ~/subscription-tracker
python3 -m http.server 8000
```
Then open http://localhost:8000 in your browser.

**Option 2: Using Node.js**
```bash
npx serve .
```

**Option 3: Direct file access**
Some browsers allow opening `index.html` directly, but PDF.js may have issues with CORS.

### Usage

1. **Enter your OpenAI API key** in the input field (stored locally, never sent anywhere except OpenAI)
2. **Drag and drop** your PDF credit card statements onto the upload zone
3. Click **"Analyze Statements"**
4. View your results:
   - **Subscriptions tab**: See all identified recurring payments with cancel links
   - **Burn Rate tab**: Visualize monthly spending trends
   - **Transactions tab**: Browse all extracted transactions

## Testing Without an API Key

Open the browser console and run:
```javascript
loadDemoData()
```
This loads sample data to preview the interface.

## How It Works

1. **PDF Parsing**: Uses PDF.js to extract text from your uploaded statements
2. **Transaction Extraction**: GPT-4 intelligently parses the messy PDF text into structured transaction data
3. **Subscription Detection**: AI analyzes transaction patterns to identify recurring charges
4. **Visualization**: Chart.js renders your spending data in easy-to-understand graphs

## Privacy

- Your API key is stored in your browser's localStorage
- PDF files are processed entirely in your browser
- Transaction data is sent to OpenAI for analysis (subject to their privacy policy)
- No data is ever sent to any other server

## Tech Stack

- HTML5 / CSS3 / Vanilla JavaScript
- PDF.js - PDF parsing
- Chart.js - Data visualization
- OpenAI GPT-4 API - Transaction parsing & subscription detection

## Screenshots

The app features a modern dark theme with:
- Drag-and-drop file upload
- Summary cards showing total monthly/yearly subscription costs
- Bar chart for monthly burn rate comparison
- Doughnut chart for category breakdown
- Sortable transactions table

## License

MIT License - feel free to modify and use as you wish!
