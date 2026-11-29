import { param, query, body } from 'express-validator';

/**
 * Validation schema for routes taking :documentId.
 */
export const documentIdParamValidation = [
  param('documentId')
    .isInt({ min: 1 })
    .withMessage('documentId must be a positive integer')
    .toInt(),
];

/**
 * Validation schema for searching within a RAG document.
 */
export const searchInDocumentValidation = [
  param('documentId')
    .isInt({ min: 1 })
    .withMessage('documentId must be a positive integer')
    .toInt(),
  query('query')
    .trim()
    .notEmpty()
    .withMessage('Search query is required')
    .isLength({ min: 1 })
    .withMessage('Query cannot be empty'),
  query('k')
    .optional()
    .isInt({ min: 1, max: 50 })
    .withMessage('k must be an integer between 1 and 50')
    .toInt(),
];

/**
 * Validation schema for querying AI against a RAG document.
 */
export const queryDocumentValidation = [
  param('documentId')
    .isInt({ min: 1 })
    .withMessage('documentId must be a positive integer')
    .toInt(),
  body('query')
    .trim()
    .notEmpty()
    .withMessage('Query is required')
    .isLength({ min: 1 })
    .withMessage('Query cannot be empty'),
];
