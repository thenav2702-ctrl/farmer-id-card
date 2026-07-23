import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ limit: '25mb', extended: true }));

  // API Route: AI Document Parsing for Farmer Registry PDF / Scanned Document
  app.post('/api/parse-document', async (req, res) => {
    try {
      const { fileBase64, mimeType, textContent } = req.body;

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(400).json({
          success: false,
          error: 'GEMINI_API_KEY is not configured on the server. Falling back to local parser.',
        });
      }

      const ai = new GoogleGenAI({ apiKey });

      const prompt = `
You are an expert AI document analyzer for Indian Farmer Registry PDFs and Kisan Certificates.
Analyze the following document (text or base64 data) and extract all farmer details into a strict JSON object.

Extract these exact JSON keys:
{
  "farmerName": "Full Name of Farmer",
  "fatherHusbandName": "Father or Husband Name",
  "registryId": "Farmer Registration ID / PM Kisan ID / State Farmer ID (e.g., UP12345678 or similar)",
  "aadhaarMasked": "Masked Aadhaar Number like XXXX-XXXX-1234 or XXXX XXXX 1234",
  "mobileNumber": "10-digit mobile number if found",
  "village": "Village / Gram name",
  "gramPanchayat": "Gram Panchayat name",
  "tehsil": "Tehsil / Sub-district / Block",
  "district": "District name",
  "state": "State name",
  "landDetails": [
    {
      "khasraNo": "Gata/Khasra/Survey Number e.g. 142/1",
      "area": "0.4500",
      "unit": "Hectare"
    }
  ],
  "totalArea": "Total land area (e.g. 0.4500 Hectare or 1.12 Acre)",
  "qrData": "Content of QR code if mentioned in text or 'N/A'"
}

Return ONLY valid JSON. Do not include markdown code block syntax or extra text outside JSON.
`;

      let contents: any[] = [];

      if (fileBase64 && mimeType) {
        // Remove data URL prefix if present
        const cleanBase64 = fileBase64.replace(/^data:[^;]+;base64,/, '');
        contents = [
          prompt,
          {
            inlineData: {
              data: cleanBase64,
              mimeType: mimeType === 'application/pdf' ? 'application/pdf' : mimeType,
            },
          },
        ];
      } else if (textContent) {
        contents = [`Document Text Context:\n${textContent}\n\n${prompt}`];
      } else {
        return res.status(400).json({ success: false, error: 'No document data provided.' });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: contents,
      });

      const responseText = response.text || '';
      // Clean JSON string
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsedData = JSON.parse(jsonMatch[0]);
        return res.json({ success: true, data: parsedData });
      } else {
        return res.status(500).json({ success: false, error: 'Could not extract structured JSON from response.' });
      }
    } catch (err: any) {
      console.error('Error in document parsing:', err);
      return res.status(500).json({ success: false, error: err.message || 'Error processing document' });
    }
  });

  // Health check
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', name: 'Farmer Card Designer API' });
  });

  // Vite setup for dev / static for prod
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Farmer Card Designer server running on http://localhost:${PORT}`);
  });
}

startServer();
