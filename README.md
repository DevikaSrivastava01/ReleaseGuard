# ReleaseGuard
### API Reliability & Release Intelligence Platform

ReleaseGuard is a full-stack API reliability platform that monitors API health, tracks incidents, runs regression tests, analyzes OpenAPI compatibility, and evaluates release readiness.

## Features

- API health monitoring
- Automated response-time and HTTP status checks
- Incident detection and recovery tracking
- API uptime and performance analytics
- Automated regression testing
- OpenAPI breaking-change detection
- Release readiness assessment
- Persistent release history using MongoDB
- JSON release assessment reports

## Tech Stack

**Frontend:** React, TypeScript, Vite, Lucide React  
**Backend:** Node.js, Express.js  
**Database:** MongoDB Atlas, Mongoose  
**Tools:** Git, GitHub, PowerShell

## Project Structure

```text
ReleaseGuard/
├── backend/
│   ├── config/
│   ├── models/
│   ├── routes/
│   ├── services/
│   ├── server.js
│   └── .env.example
└── frontend/
    ├── src/
    ├── public/
    └── package.json
```

## Getting Started

### 1. Clone the repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
cd ReleaseGuard
```

### 2. Backend setup

```bash
cd backend
npm install
```

Create a `.env` file using `.env.example`:

```env
PORT=5000
CLIENT_URL=http://localhost:5173
MONGO_URI=your_mongodb_connection_string
```

Start the backend:

```bash
npm run dev
```

### 3. Frontend setup

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the local Vite URL shown in the terminal.

## Release Validation Workflow

1. Configure API regression test cases.
2. Compare previous and proposed OpenAPI specifications.
3. Run the Release Gate assessment.
4. ReleaseGuard approves only when regression tests pass and no breaking API changes are detected.
5. Assessment results are saved in MongoDB.

## Environment Variables

| Variable | Description |
|---|---|
| PORT | Backend server port |
| CLIENT_URL | Frontend origin allowed by CORS |
| MONGO_URI | MongoDB connection string |

## Security

Never commit `.env` files, database credentials, API keys, or other secrets.

## Project Status

Core monitoring, analytics, incident tracking, regression testing, OpenAPI comparison, and release assessment workflows have been tested locally.

---
Built as a full-stack API reliability and release intelligence project.
