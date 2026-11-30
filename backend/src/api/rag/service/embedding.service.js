import { generateEmbedding } from '../../../services/gemini.service.js';

/**
 * Generates a vector embedding for a search/user query.
 *
 * @param {string} query - The query text to embed
 * @returns {Promise<number[]>} Vector array of floating point numbers
 */
export const generateQueryEmbedding = async query => {
  return await generateEmbedding(query, 'RETRIEVAL_QUERY');
};

/**
 * Generates a vector embedding for a document text chunk.
 *
 * @param {string} text - The chunk text to embed
 * @returns {Promise<number[]>} Vector array of floating point numbers
 */
export const generateDocEmbedding = async text => {
  return await generateEmbedding(text, 'RETRIEVAL_DOCUMENT');
};
