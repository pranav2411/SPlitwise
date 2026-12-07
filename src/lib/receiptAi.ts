import { CATEGORIES, type Category, type ParsedReceipt } from '../types';
import { supabase } from './supabase';

const GEMINI_KEY_STORAGE = 'ledger_gemini_api_key';

export function getSavedGeminiKey(): string {
  return (
    localStorage.getItem(GEMINI_KEY_STORAGE) ||
    (import.meta.env.VITE_GEMINI_API_KEY as string | undefined) ||
    ''
  );
}

export function saveGeminiKey(key: string): void {
  if (key.trim()) {
    localStorage.setItem(GEMINI_KEY_STORAGE, key.trim());
  } else {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  }
}

export function fileToBase64(file: File): Promise<{ base64: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(',')[1] ?? '';
      resolve({ base64, dataUrl });
    };
    reader.onerror = () => reject(new Error('Failed to read receipt file'));
    reader.readAsDataURL(file);
  });
}

function normalizeParsed(raw: Record<string, unknown>): ParsedReceipt {
  const category = (CATEGORIES as readonly string[]).includes(String(raw.category ?? ''))
    ? (raw.category as Category)
    : 'Other';
  const amount =
    typeof raw.amount === 'number' && Number.isFinite(raw.amount)
      ? raw.amount
      : typeof raw.amount === 'string'
        ? parseFloat(raw.amount) || null
        : null;

  return {
    title: typeof raw.title === 'string' ? raw.title : null,
    merchant: typeof raw.merchant === 'string' ? raw.merchant : null,
    amount,
    currency: typeof raw.currency === 'string' ? raw.currency.toUpperCase() : 'INR',
    date: typeof raw.date === 'string' ? raw.date : null,
    category,
    notes: typeof raw.notes === 'string' ? raw.notes : null,
  };
}

export async function parseReceiptWithAI(
  base64Data: string,
  mimeType: string
): Promise<ParsedReceipt> {
  // 1. Prefer Supabase Edge Function when configured
  if (supabase) {
    const { data, error } = await supabase.functions.invoke('parse-receipt', {
      body: { base64Data, mimeType },
    });
    if (!error && data && !data.error) {
      return normalizeParsed(data as Record<string, unknown>);
    }
  }

  // 2. Fallback to direct Gemini API if user configured a key
  const geminiKey = getSavedGeminiKey();
  if (!geminiKey) {
    throw new Error(
      'AI receipt parsing requires either a deployed Supabase `parse-receipt` Edge Function or a Gemini API key in Settings.'
    );
  }

  const prompt = `Extract the bill/receipt details from this document and return ONLY valid JSON matching this schema:
{
  "title": "short descriptive title (e.g. Dinner at Olive Bistro)",
  "merchant": "merchant or store name",
  "amount": 0.00,
  "currency": "3-letter ISO currency code like INR, USD, EUR",
  "date": "YYYY-MM-DD",
  "category": "one of: ${CATEGORIES.join(', ')}",
  "notes": "optional brief summary of line items"
}
If a field cannot be determined, use null (except category: use "Other", currency: use "INR").`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
      geminiKey
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inlineData: { mimeType, data: base64Data } },
            ],
          },
        ],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${text.slice(0, 180)}`);
  }

  const payload = await res.json();
  const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
  return normalizeParsed(JSON.parse(rawText) as Record<string, unknown>);
}
