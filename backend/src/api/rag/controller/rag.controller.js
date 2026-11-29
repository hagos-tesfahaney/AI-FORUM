import { StatusCodes } from 'http-status-codes';
import {
  createDocumentFromUploadService,
  listDocumentsForUserService,
  getDocumentMetaService,
  getDocumentFileService,
  searchInDocumentService,
  queryDocumentService,
  deleteDocumentService,
} from '../service/rag.service.js';

/**
 * Handles uploading and processing a RAG PDF.
 */
export const createDocumentController = async (req, res, next) => {
  try {
    const file = req.file;
    const userId = req.user.id;

    const data = await createDocumentFromUploadService({ file, userId });

    res.status(StatusCodes.CREATED).json({
      success: true,
      message: 'Document uploaded and processed.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles listing documents for the authenticated user.
 */
export const listDocumentsController = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const data = await listDocumentsForUserService(userId);

    res.status(StatusCodes.OK).json({
      success: true,
      message: 'Documents fetched successfully.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles fetching metadata for a specific document.
 */
export const getDocumentMetaController = async (req, res, next) => {
  try {
    const { documentId } = req.params;
    const userId = req.user.id;

    const data = await getDocumentMetaService({ documentId, userId });

    res.status(StatusCodes.OK).json({
      success: true,
      message: 'Document fetched successfully.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles streaming the raw PDF file for inline preview or download.
 */
export const getDocumentFileController = async (req, res, next) => {
  try {
    const { documentId } = req.params;
    const userId = req.user.id;

    const { resolvedPath, mimeType, title } = await getDocumentFileService({
      documentId,
      userId,
    });

    res.setHeader('Content-Type', mimeType || 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(title || 'document.pdf')}"`,
    );

    res.sendFile(resolvedPath);
  } catch (error) {
    next(error);
  }
};

/**
 * Handles semantic search within a specific document.
 */
export const searchInDocumentController = async (req, res, next) => {
  try {
    const { documentId } = req.params;
    const { query, k } = req.query;
    const userId = req.user.id;

    const data = await searchInDocumentService({
      documentId,
      userId,
      query,
      k,
    });

    res.status(StatusCodes.OK).json({
      success: true,
      message: 'Ranked chunk excerpts',
      data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles AI-grounded querying against a specific document.
 */
export const queryDocumentController = async (req, res, next) => {
  try {
    const { documentId } = req.params;
    const { query } = req.body;
    const userId = req.user.id;

    const data = await queryDocumentService({
      documentId,
      userId,
      query,
    });

    res.status(StatusCodes.OK).json({
      success: true,
      message: 'Answer and citations',
      data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles deleting a document and its vectors.
 */
export const deleteDocumentController = async (req, res, next) => {
  try {
    const { documentId } = req.params;
    const userId = req.user.id;

    const data = await deleteDocumentService({ documentId, userId });

    res.status(StatusCodes.OK).json({
      success: true,
      message: 'Document deleted successfully.',
      data,
    });
  } catch (error) {
    next(error);
  }
};
