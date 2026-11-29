import { apiClient } from '../core/api.client.js';

/**
 * Lists all documents uploaded by the authenticated user.
 *
 * @returns {Promise<Object>}
 */
export async function listDocuments() {
  const response = await apiClient.get('/api/rag/documents');
  return response.data;
}

/**
 * Uploads a PDF file and triggers background chunking & vector embedding.
 *
 * @param {File} file
 * @returns {Promise<Object>}
 */
export async function uploadPdf(file) {
  const formData = new FormData();
  formData.append('file', file);

  const response = await apiClient.post('/api/rag/documents', formData, {
    timeout: 120000,
  });
  return response.data;
}

/**
 * Deletes a document and its stored vectors.
 *
 * @param {number|string} documentId
 * @returns {Promise<Object>}
 */
export async function deleteDocument(documentId) {
  const response = await apiClient.delete(`/api/rag/documents/${documentId}`);
  return response.data;
}

/**
 * Performs semantic search against a document's chunks.
 *
 * @param {number|string} documentId
 * @param {string} query
 * @param {number} [k]
 * @returns {Promise<Object>}
 */
export async function searchInDocument(documentId, query, k) {
  const params = { query };
  if (k) params.k = k;

  const response = await apiClient.get(
    `/api/rag/documents/${documentId}/search`,
    { params },
  );
  return response.data;
}

/**
 * Sends a natural language query to Gemini grounded in the document context.
 *
 * @param {number|string} documentId
 * @param {string} query
 * @returns {Promise<Object>}
 */
export async function queryDocument(documentId, query) {
  const response = await apiClient.post(
    `/api/rag/documents/${documentId}/query`,
    { query },
  );
  return response.data;
}

/**
 * Retrieves the raw PDF blob.
 *
 * @param {number|string} documentId
 * @returns {Promise<Blob>}
 */
export async function fetchPdfBlob(documentId) {
  const response = await apiClient.get(
    `/api/rag/documents/${documentId}/file`,
    {
      responseType: 'blob',
    },
  );
  return response.data;
}

/**
 * Generates an object URL for PDF iframe preview.
 * Remember to call URL.revokeObjectURL(url) on cleanup!
 *
 * @param {number|string} documentId
 * @returns {Promise<string>}
 */
export async function fetchPdfObjectUrl(documentId) {
  const blob = await fetchPdfBlob(documentId);
  return URL.createObjectURL(blob);
}

/**
 * Fetches metadata and processing status for a single document.
 *
 * @param {number|string} documentId
 * @returns {Promise<Object>}
 */
export async function getDocumentMeta(documentId) {
  const response = await apiClient.get(`/api/rag/documents/${documentId}`);
  return response.data;
}
