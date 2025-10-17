export type ScoresMap = Record<string, number>;

export interface PredictionResult {
  label: string;
  confidence: number;
  scores?: ScoresMap;
  raw?: unknown;
}

function getApiBaseUrl(): string | undefined {
  const base = import.meta.env.VITE_API_BASE_URL as string | undefined;
  return base?.replace(/\/$/, '');
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getApiBaseUrl();
  if (!base) {
    throw new Error('API base URL is not configured (VITE_API_BASE_URL)');
  }
  const res = await fetch(`${base}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Request failed ${res.status}: ${text || res.statusText}`);
  }
  return res.json() as Promise<T>;
}

function normalizePrediction(data: any): PredictionResult {
  const scores: ScoresMap | undefined = data.scores || data.probs || data.probabilities || undefined;
  const confidence: number = typeof data.confidence === 'number'
    ? data.confidence
    : typeof data.probability === 'number'
      ? data.probability
      : typeof data.score === 'number'
        ? data.score
        : scores
          ? Math.max(...Object.values(scores))
          : 0;
  const label: string = data.label || data.prediction || (scores ? Object.entries(scores).sort((a,b)=>b[1]-a[1])[0]?.[0] : 'unknown');
  return { label, confidence, scores, raw: data };
}

export async function analyzeText(text: string): Promise<PredictionResult> {
  const data = await requestJson<any>('/predict', {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
  return normalizePrediction(data);
}

export interface BulkItemInput { id: string; text: string }
export interface BulkItemOutput extends PredictionResult { id: string; text: string }

export async function analyzeBulk(items: BulkItemInput[]): Promise<BulkItemOutput[]> {
  try {
    const data = await requestJson<any>('/predict/bulk', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
    const outputs: BulkItemOutput[] = (data.items || data || []).map((row: any) => ({
      id: row.id ?? '',
      text: row.text ?? '',
      ...normalizePrediction(row),
    }));
    return outputs;
  } catch {
    const results: BulkItemOutput[] = [];
    for (const item of items) {
      const single = await analyzeText(item.text);
      results.push({ id: item.id, text: item.text, ...single });
    }
    return results;
  }
}
