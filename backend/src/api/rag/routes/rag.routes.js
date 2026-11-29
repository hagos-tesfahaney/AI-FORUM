import express from 'express';
import { authenticateUser } from '../../../middleware/authentication.js';
import { validationErrorHandler } from '../../../middleware/validation-handler.js';
import {
  ragUpload,
  createDocumentMulterErrorHandler,
} from '../config/rag.upload.config.js';
import {
  createDocumentController,
  listDocumentsController,
  getDocumentMetaController,
  getDocumentFileController,
  searchInDocumentController,
  queryDocumentController,
  deleteDocumentController,
} from '../controller/rag.controller.js';
import {
  documentIdParamValidation,
  searchInDocumentValidation,
  queryDocumentValidation,
} from '../validations/rag.validation.js';

const router = express.Router();

// All RAG routes require authentication
router.use(authenticateUser);

/**
 * @route POST /api/rag/documents
 * @desc Upload a PDF and process its text/vectors
 * @access Protected
 */
router.post(
  '/documents',
  ragUpload.single('file'),
  createDocumentMulterErrorHandler,
  createDocumentController,
);

/**
 * @route GET /api/rag/documents
 * @desc List all documents for the authenticated user
 * @access Protected
 */
router.get('/documents', listDocumentsController);

/**
 * @route GET /api/rag/documents/:documentId
 * @desc Get document metadata and status
 * @access Protected
 */
router.get(
  '/documents/:documentId',
  documentIdParamValidation,
  validationErrorHandler,
  getDocumentMetaController,
);

/**
 * @route GET /api/rag/documents/:documentId/file
 * @desc Stream raw PDF file for inline view or preview
 * @access Protected
 */
router.get(
  '/documents/:documentId/file',
  documentIdParamValidation,
  validationErrorHandler,
  getDocumentFileController,
);

/**
 * @route GET /api/rag/documents/:documentId/search
 * @desc Semantic search within a specific document's chunks
 * @access Protected
 */
router.get(
  '/documents/:documentId/search',
  searchInDocumentValidation,
  validationErrorHandler,
  searchInDocumentController,
);

/**
 * @route POST /api/rag/documents/:documentId/query
 * @desc Ask an AI question grounded in the document context
 * @access Protected
 */
router.post(
  '/documents/:documentId/query',
  queryDocumentValidation,
  validationErrorHandler,
  queryDocumentController,
);

/**
 * @route DELETE /api/rag/documents/:documentId
 * @desc Delete document and its chunk vectors
 * @access Protected
 */
router.delete(
  '/documents/:documentId',
  documentIdParamValidation,
  validationErrorHandler,
  deleteDocumentController,
);

export default router;
