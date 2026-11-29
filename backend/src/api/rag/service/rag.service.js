import fs from 'fs';
import path from 'path';
import { safeExecute } from '../../../../db/config.js';
import {
  BadRequestError,
  NotFoundError,
} from '../../../utils/errors/index.js';
import {
  generateEmbedding,
  generateTextContent,
} from '../../../services/gemini.service.js';
import { cosineSimilarity } from '../../../utils/vector.js';

const RAG_CHUNK_CHARS = parseInt(process.env.RAG_CHUNK_CHARS, 10) || 900;
const RAG_CHUNK_OVERLAP = parseInt(process.env.RAG_CHUNK_OVERLAP, 10) || 120;
const RAG_MAX_CHUNKS_PER_DOC =
  parseInt(process.env.RAG_MAX_CHUNKS_PER_DOC, 10) || 1000;
const RAG_MAX_PDFS_PER_USER =
  parseInt(process.env.RAG_MAX_PDFS_PER_USER, 10) || 20;
const RAG_MIN_TEXT_CHARS =
  parseInt(process.env.RAG_MIN_TEXT_CHARS, 10) || 50;
const RAG_SEARCH_THRESHOLD = process.env.RAG_SEARCH_THRESHOLD
  ? parseFloat(process.env.RAG_SEARCH_THRESHOLD)
  : 0.45;
const RAG_SEARCH_K = parseInt(process.env.RAG_SEARCH_K, 10) || 10;

/**
 * Splits text into overlapping chunks.
 */
export const chunkText = (
  text,
  chunkSize = RAG_CHUNK_CHARS,
  overlap = RAG_CHUNK_OVERLAP,
  maxChunks = RAG_MAX_CHUNKS_PER_DOC,
) => {
  if (!text || typeof text !== 'string') return [];
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (normalized.length <= chunkSize) {
    return [normalized];
  }

  const chunks = [];
  let startIndex = 0;
  while (startIndex < normalized.length && chunks.length < maxChunks) {
    let endIndex = startIndex + chunkSize;
    if (endIndex >= normalized.length) {
      chunks.push(normalized.slice(startIndex).trim());
      break;
    }

    const slice = normalized.slice(startIndex, endIndex);
    const lastNewline = slice.lastIndexOf('\n');
    const lastSpace = slice.lastIndexOf(' ');
    const breakPoint =
      lastNewline > chunkSize * 0.7
        ? lastNewline
        : lastSpace > chunkSize * 0.7
        ? lastSpace
        : chunkSize;

    const chunkContent = normalized
      .slice(startIndex, startIndex + breakPoint)
      .trim();
    if (chunkContent.length > 0) {
      chunks.push(chunkContent);
    }
    startIndex += Math.max(1, breakPoint - overlap);
  }
  return chunks;
};

/**
 * Parses raw text from a PDF buffer using pdf-parse v2.
 */
export const extractPdfText = async buffer => {
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: buffer });
  const result = await parser.getText();
  return result?.text || '';
};

/**
 * Uploads, parses, chunks, embeds, and saves a RAG document.
 */
export const createDocumentFromUploadService = async ({ file, userId }) => {
  if (!file) {
    throw new BadRequestError('No file uploaded.');
  }

  // Check user PDF cap
  const countSql =
    'SELECT COUNT(*) as count FROM documents WHERE user_id = ?';
  const countRows = await safeExecute(countSql, [userId]);
  if (countRows[0]?.count >= RAG_MAX_PDFS_PER_USER) {
    throw new BadRequestError(
      `User document limit reached (maximum ${RAG_MAX_PDFS_PER_USER} PDFs).`,
    );
  }

  const title = file.originalname || 'document.pdf';
  const mimeType = file.mimetype || 'application/pdf';
  const storagePath = path.resolve(file.path);
  const byteSize = file.size || 0;

  // Insert initial record in 'processing' status
  const insertSql = `
    INSERT INTO documents (user_id, title, mime_type, storage_path, byte_size, status)
    VALUES (?, ?, ?, ?, ?, 'processing')
  `;
  const insertResult = await safeExecute(insertSql, [
    userId,
    title,
    mimeType,
    storagePath,
    byteSize,
  ]);
  const documentId = insertResult.insertId;

  try {
    const fileBuffer = await fs.promises.readFile(storagePath);
    const extractedText = await extractPdfText(fileBuffer);

    if (!extractedText || extractedText.trim().length < RAG_MIN_TEXT_CHARS) {
      throw new Error(
        `Extracted text is too short (< ${RAG_MIN_TEXT_CHARS} chars). The PDF might be scanned or image-only.`,
      );
    }

    const chunks = chunkText(extractedText);
    if (chunks.length === 0) {
      throw new Error('Failed to create text chunks from PDF.');
    }

    // Process chunk insertion and embedding generation in parallel batches of 5 for speed
    const BATCH_SIZE = 5;
    for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
      const batch = chunks.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (chunk, batchIdx) => {
          const chunkIndex = i + batchIdx;
          const chunkInsertSql = `
            INSERT INTO document_chunks (document_id, chunk_index, content)
            VALUES (?, ?, ?)
          `;
          const chunkResult = await safeExecute(chunkInsertSql, [
            documentId,
            chunkIndex,
            chunk,
          ]);
          const chunkId = chunkResult.insertId;

          try {
            const embedding = await generateEmbedding(
              chunk,
              'RETRIEVAL_DOCUMENT',
            );
            const vectorSql = `
              INSERT INTO document_chunk_vectors (chunk_id, source_text, embedding, status)
              VALUES (?, ?, ?, 'ready')
            `;
            await safeExecute(vectorSql, [
              chunkId,
              chunk.slice(0, 500),
              JSON.stringify(embedding),
            ]);
          } catch (embErr) {
            const vectorFailedSql = `
              INSERT INTO document_chunk_vectors (chunk_id, source_text, embedding, status)
              VALUES (?, ?, ?, 'failed')
            `;
            await safeExecute(vectorFailedSql, [
              chunkId,
              chunk.slice(0, 500),
              JSON.stringify([]),
            ]);
          }
        }),
      );
    }

    // Mark document as ready
    await safeExecute(
      "UPDATE documents SET status = 'ready', error_message = NULL WHERE document_id = ?",
      [documentId],
    );
  } catch (error) {
    await safeExecute(
      "UPDATE documents SET status = 'failed', error_message = ? WHERE document_id = ?",
      [error.message || 'Processing failed', documentId],
    );
  }

  // Fetch final document record
  const fetchSql = 'SELECT * FROM documents WHERE document_id = ? LIMIT 1';
  const rows = await safeExecute(fetchSql, [documentId]);
  const doc = rows[0];

  return {
    document_id: doc.document_id,
    title: doc.title,
    mime_type: doc.mime_type,
    byte_size: doc.byte_size,
    status: doc.status,
    error_message: doc.error_message,
    created_at: doc.created_at,
    updated_at: doc.updated_at,
    user_id: doc.user_id,
    storage_path: doc.storage_path,
  };
};

/**
 * Lists all documents uploaded by a user.
 */
export const listDocumentsForUserService = async userId => {
  const sql = `
    SELECT 
      document_id,
      user_id,
      title,
      mime_type,
      storage_path,
      byte_size,
      status,
      error_message,
      created_at,
      updated_at
    FROM documents 
    WHERE user_id = ? 
    ORDER BY created_at DESC
  `;
  const rows = await safeExecute(sql, [userId]);
  return rows.map(doc => ({
    document_id: doc.document_id,
    id: doc.document_id,
    title: doc.title,
    mime_type: doc.mime_type,
    byte_size: Number(doc.byte_size),
    status: doc.status,
    error_message: doc.error_message,
    created_at: doc.created_at,
    updated_at: doc.updated_at,
    user_id: doc.user_id,
    storage_path: doc.storage_path,
  }));
};

/**
 * Gets metadata for a specific document owned by the user.
 */
export const getDocumentMetaService = async ({ documentId, userId }) => {
  const sql = `
    SELECT 
      document_id,
      user_id,
      title,
      mime_type,
      storage_path,
      byte_size,
      status,
      error_message,
      created_at,
      updated_at
    FROM documents 
    WHERE document_id = ? AND user_id = ? 
    LIMIT 1
  `;
  const rows = await safeExecute(sql, [documentId, userId]);
  if (!rows || rows.length === 0) {
    throw new NotFoundError('Document not found');
  }

  const doc = rows[0];
  return {
    document_id: doc.document_id,
    id: doc.document_id,
    title: doc.title,
    mime_type: doc.mime_type,
    byte_size: Number(doc.byte_size),
    status: doc.status,
    error_message: doc.error_message,
    created_at: doc.created_at,
    updated_at: doc.updated_at,
    user_id: doc.user_id,
    storage_path: doc.storage_path,
  };
};

/**
 * Retrieves the absolute disk path for streaming a document PDF.
 */
export const getDocumentFileService = async ({ documentId, userId }) => {
  const sql = `
    SELECT document_id, title, mime_type, storage_path 
    FROM documents 
    WHERE document_id = ? AND user_id = ? 
    LIMIT 1
  `;
  const rows = await safeExecute(sql, [documentId, userId]);
  if (!rows || rows.length === 0) {
    throw new NotFoundError('Document not found');
  }

  const doc = rows[0];
  const resolvedPath = path.resolve(doc.storage_path);
  if (!fs.existsSync(resolvedPath)) {
    throw new NotFoundError('PDF file not found on disk');
  }

  return {
    resolvedPath,
    mimeType: doc.mime_type,
    title: doc.title,
  };
};

/**
 * Searches semantically within a document using cosine similarity against chunk vectors.
 */
export const searchInDocumentService = async ({
  documentId,
  userId,
  query,
  k = 5,
}) => {
  const docSql = `
    SELECT document_id, status 
    FROM documents 
    WHERE document_id = ? AND user_id = ? 
    LIMIT 1
  `;
  const docRows = await safeExecute(docSql, [documentId, userId]);
  if (!docRows || docRows.length === 0) {
    throw new NotFoundError('Document not found');
  }

  if (docRows[0].status !== 'ready') {
    throw new BadRequestError('Document is not ready for search yet.');
  }

  const queryEmbedding = await generateEmbedding(query, 'RETRIEVAL_QUERY');

  const chunkSql = `
    SELECT 
      dc.chunk_id AS chunkId,
      dc.chunk_index AS chunkIndex,
      dc.content,
      dcv.embedding
    FROM document_chunks dc
    INNER JOIN document_chunk_vectors dcv ON dc.chunk_id = dcv.chunk_id
    WHERE dc.document_id = ? AND dcv.status = 'ready'
  `;
  const chunkRows = await safeExecute(chunkSql, [documentId]);

  const scoredMatches = [];
  for (const row of chunkRows) {
    try {
      const vector =
        typeof row.embedding === 'string'
          ? JSON.parse(row.embedding)
          : row.embedding;
      const score = cosineSimilarity(queryEmbedding, vector);
      if (score >= RAG_SEARCH_THRESHOLD) {
        scoredMatches.push({
          chunkId: row.chunkId,
          chunkIndex: row.chunkIndex,
          score: Number(score.toFixed(4)),
          excerpt: row.content,
        });
      }
    } catch {
      // skip invalid vector
    }
  }

  scoredMatches.sort((a, b) => b.score - a.score);
  const topK = scoredMatches.slice(0, k || RAG_SEARCH_K);

  return {
    query,
    results: topK,
  };
};

/**
 * Answers a user's question grounded in the document context.
 */
export const queryDocumentService = async ({ documentId, userId, query }) => {
  const searchResult = await searchInDocumentService({
    documentId,
    userId,
    query,
    k: 5,
  });

  const chunks = searchResult.results || [];
  if (chunks.length === 0) {
    return {
      answer:
        'I could not find relevant context in this document to answer your question. Please try rephrasing or asking something directly mentioned in the document.',
      citations: [],
      chunksUsed: [],
    };
  }

  const contextText = chunks
    .map(
      (c, idx) =>
        `[ref ${idx + 1}] (Section ${c.chunkIndex + 1}):\n${c.excerpt}`,
    )
    .join('\n\n---\n\n');

  const prompt = `You are an AI assistant answering questions strictly based on the provided document excerpts below.
Follow these rules:
1. Base your answer solely on the provided context excerpts. Do not fabricate information.
2. If the excerpts do not contain the answer, say "Based on the provided document, I cannot find an answer to this question."
3. Cite the relevant source excerpts in your text using [ref 1], [ref 2], etc.
4. Format your answer nicely using markdown.

--- CONTEXT EXCERPTS ---
${contextText}

--- USER QUESTION ---
${query}

--- ANSWER ---`;

  let answer = '';
  try {
    answer = await generateTextContent(prompt);
  } catch (error) {
    answer = `Error generating AI answer: ${error.message}`;
  }

  return {
    answer,
    citations: chunks.map((c, idx) => ({
      ref: idx + 1,
      chunkIndex: c.chunkIndex,
    })),
    chunksUsed: chunks.map(c => c.chunkId),
  };
};

/**
 * Safely deletes a document and removes the file from disk.
 */
export const deleteDocumentService = async ({ documentId, userId }) => {
  const sql = `
    SELECT document_id, storage_path 
    FROM documents 
    WHERE document_id = ? AND user_id = ? 
    LIMIT 1
  `;
  const rows = await safeExecute(sql, [documentId, userId]);
  if (!rows || rows.length === 0) {
    throw new NotFoundError('Document not found');
  }

  const doc = rows[0];

  // Remove file from disk
  if (doc.storage_path) {
    try {
      await fs.promises.unlink(path.resolve(doc.storage_path));
    } catch {
      // Ignore if file is already deleted
    }
  }

  // Delete from DB (CASCADE removes chunks and vectors)
  await safeExecute('DELETE FROM documents WHERE document_id = ?', [documentId]);

  return { id: documentId };
};
