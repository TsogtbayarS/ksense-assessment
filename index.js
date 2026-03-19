const BASE_URL = "https://assessment.ksensetech.com/api";
const API_KEY = "ak_09d872f147e35f923d3c98864dd92561455626a2a186e8a4";

// fetchPage
async function fetchPage(page, retries = 5) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(`${BASE_URL}/patients?page=${page}&limit=10`, {
        headers: { "x-api-key": API_KEY }
      });

      if (res.status === 429 || res.status >= 500) {
        throw new Error(`Retryable error: ${res.status}`);
      }

      if (!res.ok) {
        throw new Error(`HTTP error: ${res.status}`);
      }

      return await res.json();
    } catch (err) {
      console.log(`Retry ${i + 1} for page ${page}...`);
      if (i === retries - 1) throw err;
      await new Promise(r => setTimeout(r, 500 * Math.pow(2, i)));
    }
  }
}

// getAllPatients
async function getAllPatients() {
  const allPatients = [];
  let page = 1;
  let totalPages = 1;

  while (page <= totalPages) {
    console.log(`Fetching page ${page}...`);

    const data = await fetchPage(page);

    const patients = Array.isArray(data.data)
      ? data.data
      : Array.isArray(data.patients)
      ? data.patients
      : [];

    if (data.pagination && data.pagination.totalPages) {
      totalPages = data.pagination.totalPages;
    } else {
      const total = Number(data.total_records || 0);
      const perPage = Number(data.per_page || 10);
      totalPages = Math.ceil(total / perPage);
    }

    allPatients.push(...patients);
    page++;
  }

  return allPatients;
}

//  isBlank 
function isBlank(value) {
  return value === null || value === undefined || String(value).trim() === "";
}

function isValidNumberStrict(value) {
  if (isBlank(value)) return false;
  return !isNaN(Number(value));
}

// parseBP 
function parseBP(bp) {
  if (typeof bp !== "string") return null;
  const trimmed = bp.trim();

  if (!trimmed.includes("/")) return null;

  const parts = trimmed.split("/");
  if (parts.length !== 2) return null;

  const [sysRaw, diaRaw] = parts;

  if (isBlank(sysRaw) || isBlank(diaRaw)) return null;
  if (isNaN(Number(sysRaw)) || isNaN(Number(diaRaw))) return null;

  return {
    sys: Number(sysRaw),
    dia: Number(diaRaw)
  };
}

function bpScore(bp) {
  const parsed = parseBP(bp);
  if (!parsed) return 0;

  const { sys, dia } = parsed;

  let sysScore = 0;
  let diaScore = 0;

  if (sys < 120) sysScore = 0;
  else if (sys <= 129) sysScore = 1;
  else if (sys <= 139) sysScore = 2;
  else sysScore = 3;

  if (dia < 80) diaScore = 0;
  else if (dia <= 89) diaScore = 2;
  else diaScore = 3;

  return Math.max(sysScore, diaScore);
}

//  tempScore 
function tempScore(temp) {
  if (!isValidNumberStrict(temp)) return 0;

  const t = Number(temp);

  if (t <= 99.5) return 0;
  if (t <= 100.9) return 1;
  return 2;
}

//  ageScore 
function ageScore(age) {
  if (!isValidNumberStrict(age)) return 0;

  const a = Number(age);

  if (a < 40) return 0;
  if (a <= 65) return 1;
  return 2;
}

// hasInvalidData
function hasInvalidData(patient) {
  const bpValid = parseBP(patient.blood_pressure) !== null;
  const tempValid = isValidNumberStrict(patient.temperature);
  const ageValid = isValidNumberStrict(patient.age);

  return !bpValid || !tempValid || !ageValid;
}

// Submit 
async function submitResults(results) {
  const res = await fetch(`${BASE_URL}/submit-assessment`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": API_KEY
    },
    body: JSON.stringify(results)
  });

  const data = await res.json();
  console.log("RESULT:", JSON.stringify(data, null, 2));
}

//  Main 
async function main() {
  const patients = await getAllPatients();

  const highRisk = new Set();
  const fever = new Set();
  const dataIssues = new Set();

  for (const p of patients) {
    const bp = bpScore(p.blood_pressure);
    const temp = tempScore(p.temperature);
    const age = ageScore(p.age);
    const total = bp + temp + age;

    // console.log(`Patient ${p.patient_id}: BP=${bp}, Temp=${temp}, Age=${age}, Total=${total}`);

    if (total >= 4) {
      highRisk.add(p.patient_id);
    }

    if (isValidNumberStrict(p.temperature) && Number(p.temperature) >= 99.6) {
      fever.add(p.patient_id);
    }

    if (hasInvalidData(p)) {
      dataIssues.add(p.patient_id);
    }
  }

  const results = {
    high_risk_patients: [...highRisk].sort(),
    fever_patients: [...fever].sort(),
    data_quality_issues: [...dataIssues].sort()
  };

  console.log("RESULTS:", JSON.stringify(results, null, 2));

  await submitResults(results);
}

main().catch(err => {
  console.error("Fatal error:", err);
});