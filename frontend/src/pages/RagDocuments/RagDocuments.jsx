import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  FileText,
  UploadCloud,
  Trash2,
  Sparkles,
  Search,
  Eye,
  AlertCircle,
  RotateCcw,
  BookOpen,
} from 'lucide-react';
import {
  listDocuments,
  uploadPdf,
  deleteDocument,
  searchInDocument,
  queryDocument,
  fetchPdfObjectUrl,
  getDocumentMeta,
} from '../../services/rag/rag.service.js';
import { formatBytes, timeAgo } from '../../lib/utils.js';
import RagAnswerBody from '../../components/RagAnswerBody/RagAnswerBody.jsx';
import styles from './RagDocuments.module.css';

export default function RagDocuments() {
  const [documents, setDocuments] = useState([]);
  const [activeDoc, setActiveDoc] = useState(null);
  const [isLoadingDocs, setIsLoadingDocs] = useState(true);
  const [docsError, setDocsError] = useState(null);

  // Upload state
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef(null);

  // Active view tab state: 'ask' | 'search' | 'preview'
  const [activeTab, setActiveTab] = useState('ask');

  // Tab 1: Ask AI state
  const [askQuery, setAskQuery] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [askError, setAskError] = useState(null);
  const [askResult, setAskResult] = useState(null);

  // Tab 2: Semantic Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [searchResults, setSearchResults] = useState(null);

  // Tab 3: PDF Preview state
  const [previewUrl, setPreviewUrl] = useState(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState(null);

  // Fetch document list on mount
  const fetchDocs = useCallback(async (isCancelledCheck = () => false) => {
    try {
      const res = await listDocuments();
      if (!isCancelledCheck()) {
        const list = res.data || [];
        setDocuments(list);
        setDocsError(null);
        setIsLoadingDocs(false);

        // Keep active document in sync or select first if none selected
        setActiveDoc(prev => {
          if (!prev && list.length > 0) return list[0];
          if (prev) {
            const found = list.find(
              d => (d.document_id || d.id) === (prev.document_id || prev.id),
            );
            return found || list[0] || null;
          }
          return null;
        });
      }
    } catch (err) {
      if (!isCancelledCheck()) {
        setDocsError(
          err.response?.data?.message || 'Failed to load document library.',
        );
        setIsLoadingDocs(false);
      }
    }
  }, []);

  useEffect(() => {
    let isCancelled = false;
    fetchDocs(() => isCancelled);
    return () => {
      isCancelled = true;
    };
  }, [fetchDocs]);

  // Polling when active document is 'processing'
  useEffect(() => {
    if (!activeDoc || activeDoc.status !== 'processing') return;

    const interval = setInterval(async () => {
      const docId = activeDoc.document_id || activeDoc.id;
      try {
        const metaRes = await getDocumentMeta(docId);
        const updated = metaRes.data;
        if (updated) {
          setActiveDoc(updated);
          setDocuments(prev =>
            prev.map(d =>
              (d.document_id || d.id) === docId ? updated : d,
            ),
          );
        }
      } catch {
        // ignore polling error
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [activeDoc]);

  // Handle PDF Preview URL generation and cleanup
  useEffect(() => {
    let currentUrl = null;
    let isCancelled = false;

    if (activeTab === 'preview' && activeDoc && activeDoc.status === 'ready') {
      const docId = activeDoc.document_id || activeDoc.id;
      const loadPreview = async () => {
        setIsLoadingPreview(true);
        setPreviewError(null);
        try {
          const url = await fetchPdfObjectUrl(docId);
          if (!isCancelled) {
            currentUrl = url;
            setPreviewUrl(url);
            setIsLoadingPreview(false);
          } else {
            URL.revokeObjectURL(url);
          }
        } catch (err) {
          if (!isCancelled) {
            setPreviewError(
              err.response?.data?.message || 'Failed to load PDF preview.',
            );
            setIsLoadingPreview(false);
          }
        }
      };

      loadPreview();
    } else {
      setPreviewUrl(null);
    }

    return () => {
      isCancelled = true;
      if (currentUrl) {
        URL.revokeObjectURL(currentUrl);
      }
    };
  }, [activeTab, activeDoc]);

  // Reset tab query responses when active document changes
  const handleSelectDoc = doc => {
    setActiveDoc(doc);
    setAskResult(null);
    setAskError(null);
    setSearchResults(null);
    setSearchError(null);
  };

  // Upload handler
  const handleFileUpload = async file => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setUploadError('Please select a valid PDF file.');
      return;
    }

    setIsUploading(true);
    setUploadError(null);

    try {
      const res = await uploadPdf(file);
      const newDoc = res.data;
      setDocuments(prev => [newDoc, ...prev.filter(d => (d.document_id || d.id) !== (newDoc.document_id || newDoc.id))]);
      setActiveDoc(newDoc);
      setActiveTab('ask');
      setIsUploading(false);
    } catch (err) {
      console.error('PDF upload error:', err);
      setUploadError(
        err.response?.data?.message ||
          err.message ||
          'Failed to upload and process PDF.',
      );
      setIsUploading(false);
      // Re-fetch docs in case backend finished processing despite request interruption
      fetchDocs();
    }
  };

  const handleDrop = e => {
    e.preventDefault();
    setIsDragOver(false);
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      handleFileUpload(files[0]);
    }
  };

  // Delete handler
  const handleDeleteDoc = async (e, docId) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this document?')) {
      return;
    }

    try {
      await deleteDocument(docId);
      setDocuments(prev => {
        const nextList = prev.filter(
          d => (d.document_id || d.id) !== docId,
        );
        if (activeDoc && (activeDoc.document_id || activeDoc.id) === docId) {
          setActiveDoc(nextList[0] || null);
        }
        return nextList;
      });
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete document.');
    }
  };

  // Ask AI handler
  const handleAskSubmit = async e => {
    e.preventDefault();
    if (!askQuery.trim() || !activeDoc) return;

    setIsAsking(true);
    setAskError(null);
    const docId = activeDoc.document_id || activeDoc.id;

    try {
      const res = await queryDocument(docId, askQuery.trim());
      setAskResult(res.data);
      setIsAsking(false);
    } catch (err) {
      setAskError(
        err.response?.data?.message || 'Failed to get answer from AI.',
      );
      setIsAsking(false);
    }
  };

  // Semantic Search handler
  const handleSearchSubmit = async e => {
    e.preventDefault();
    if (!searchQuery.trim() || !activeDoc) return;

    setIsSearching(true);
    setSearchError(null);
    const docId = activeDoc.document_id || activeDoc.id;

    try {
      const res = await searchInDocument(docId, searchQuery.trim(), 10);
      setSearchResults(res.data?.results || []);
      setIsSearching(false);
    } catch (err) {
      setSearchError(
        err.response?.data?.message || 'Failed to perform semantic search.',
      );
      setIsSearching(false);
    }
  };

  return (
    <div className={styles.container}>
      {/* Left Column: Document Library & Upload */}
      <aside className={styles.sidebar}>
        <div className={styles.sidebarHeader}>
          <h2 className={styles.sidebarTitle}>Document library</h2>
          <span className={styles.docCount}>
            {documents.length} {documents.length === 1 ? 'PDF' : 'PDFs'}
          </span>
        </div>

        {/* Upload Dropzone */}
        <div
          className={`${styles.dropzone} ${
            isDragOver ? styles['dropzone--dragOver'] : ''
          }`}
          onDragOver={e => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role='button'
          tabIndex={0}
          onKeyDown={e => {
            if (e.key === 'Enter') fileInputRef.current?.click();
          }}
        >
          <input
            ref={fileInputRef}
            type='file'
            accept='application/pdf,.pdf'
            className={styles.hiddenInput}
            onChange={e => {
              if (e.target.files?.[0]) {
                handleFileUpload(e.target.files[0]);
                e.target.value = '';
              }
            }}
          />
          <UploadCloud size={24} className={styles.dropzone__icon} />
          <p className={styles.dropzone__text}>
            {isUploading ? 'Uploading & indexing...' : 'Upload PDF Document'}
          </p>
          <p className={styles.dropzone__subtext}>
            Drag & drop or click to browse (Max 10MB)
          </p>
        </div>

        {uploadError && (
          <div className={styles.uploadError}>
            <AlertCircle size={16} />
            <span>{uploadError}</span>
          </div>
        )}

        {/* Document List */}
        <div className={styles.docList}>
          {isLoadingDocs ? (
            <div className={styles.loadingContainer}>
              <div className={styles.spinner} />
              <p>Loading documents...</p>
            </div>
          ) : docsError ? (
            <div className={styles.uploadError}>
              <AlertCircle size={16} />
              <span>{docsError}</span>
            </div>
          ) : documents.length === 0 ? (
            <div className={styles.emptyList}>
              <p>No documents uploaded yet. Add a PDF above to begin.</p>
            </div>
          ) : (
            documents.map(doc => {
              const docId = doc.document_id || doc.id;
              const isActive =
                activeDoc && (activeDoc.document_id || activeDoc.id) === docId;

              return (
                <div
                  key={docId}
                  className={`${styles.docItem} ${
                    isActive ? styles['docItem--active'] : ''
                  }`}
                  onClick={() => handleSelectDoc(doc)}
                  role='button'
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleSelectDoc(doc);
                  }}
                >
                  <div className={styles.docItem__info}>
                    <FileText size={18} className={styles.docItem__icon} />
                    <div className={styles.docItem__textWrap}>
                      <h4 className={styles.docItem__title} title={doc.title}>
                        {doc.title}
                      </h4>
                      <p className={styles.docItem__meta}>
                        <span
                          className={`${styles.statusBadge} ${
                            styles[`statusBadge--${doc.status}`] || ''
                          }`}
                        >
                          {doc.status}
                        </span>
                        <span>•</span>
                        <span>{formatBytes(doc.byte_size)}</span>
                      </p>
                    </div>
                  </div>

                  <button
                    type='button'
                    className={styles.docItem__delete}
                    onClick={e => handleDeleteDoc(e, docId)}
                    title='Delete document'
                    aria-label='Delete document'
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Column: Active Document Viewer & Interactions */}
      <main className={styles.mainView}>
        {!activeDoc ? (
          <div className={styles.emptySelection}>
            <BookOpen size={48} className={styles.emptySelection__icon} />
            <h3 className={styles.emptySelection__title}>
              No document selected
            </h3>
            <p className={styles.emptySelection__desc}>
              Select a PDF from your library on the left, or upload a new one to
              run semantic search and ask grounded AI questions.
            </p>
          </div>
        ) : (
          <>
            {/* Document Header */}
            <header className={styles.activeHeader}>
              <div className={styles.activeHeader__info}>
                <div className={styles.activeHeader__iconWrap}>
                  <FileText size={22} />
                </div>
                <div>
                  <h3 className={styles.activeHeader__title}>
                    {activeDoc.title}
                  </h3>
                  <p className={styles.activeHeader__meta}>
                    <span
                      className={`${styles.statusBadge} ${
                        styles[`statusBadge--${activeDoc.status}`] || ''
                      }`}
                    >
                      {activeDoc.status}
                    </span>
                    <span>•</span>
                    <span>{formatBytes(activeDoc.byte_size)}</span>
                    <span>•</span>
                    <span>Uploaded {timeAgo(activeDoc.created_at)}</span>
                  </p>
                </div>
              </div>

              <button
                type='button'
                className={styles.deleteButton}
                onClick={e =>
                  handleDeleteDoc(e, activeDoc.document_id || activeDoc.id)
                }
              >
                <Trash2 size={14} />
                <span>Delete</span>
              </button>
            </header>

            {/* If Document is still processing */}
            {activeDoc.status === 'processing' && (
              <div className={styles.loadingContainer}>
                <div className={styles.spinner} />
                <h4>Processing document...</h4>
                <p>Extracting text, chunking passages, and computing AI embeddings.</p>
              </div>
            )}

            {/* If Document failed */}
            {activeDoc.status === 'failed' && (
              <div className={styles.uploadError}>
                <AlertCircle size={20} />
                <div>
                  <strong>Document Processing Failed</strong>
                  <p style={{ margin: 0 }}>
                    {activeDoc.error_message ||
                      'The PDF could not be processed. It might be scanned or image-based.'}
                  </p>
                </div>
              </div>
            )}

            {/* If Document is ready: Show 3 Tabs */}
            {activeDoc.status === 'ready' && (
              <>
                <nav className={styles.tabs} aria-label='Document tabs'>
                  <button
                    type='button'
                    className={`${styles.tabBtn} ${
                      activeTab === 'ask' ? styles['tabBtn--active'] : ''
                    }`}
                    onClick={() => setActiveTab('ask')}
                  >
                    <Sparkles size={15} />
                    <span>Ask AI</span>
                  </button>
                  <button
                    type='button'
                    className={`${styles.tabBtn} ${
                      activeTab === 'search' ? styles['tabBtn--active'] : ''
                    }`}
                    onClick={() => setActiveTab('search')}
                  >
                    <Search size={15} />
                    <span>Search</span>
                  </button>
                  <button
                    type='button'
                    className={`${styles.tabBtn} ${
                      activeTab === 'preview' ? styles['tabBtn--active'] : ''
                    }`}
                    onClick={() => setActiveTab('preview')}
                  >
                    <Eye size={15} />
                    <span>Preview</span>
                  </button>
                </nav>

                {/* Tab 1: Ask AI */}
                {activeTab === 'ask' && (
                  <div className={styles.tabContent}>
                    <p className={styles.tabSubtitle}>
                      Ask questions grounded strictly in this PDF&apos;s text.
                      Citations correspond to sections from the document.
                    </p>

                    <form onSubmit={handleAskSubmit} className={styles.queryForm}>
                      <input
                        type='text'
                        value={askQuery}
                        onChange={e => setAskQuery(e.target.value)}
                        placeholder='Ask anything about this document…'
                        className={styles.queryInput}
                        disabled={isAsking}
                      />
                      <button
                        type='submit'
                        className={styles.actionBtn}
                        disabled={isAsking || !askQuery.trim()}
                      >
                        <Sparkles size={16} />
                        <span>{isAsking ? 'Thinking...' : 'Ask AI'}</span>
                      </button>
                    </form>

                    {askError && (
                      <div className={styles.uploadError}>
                        <AlertCircle size={16} />
                        <span>{askError}</span>
                      </div>
                    )}

                    {isAsking && (
                      <div className={styles.loadingContainer}>
                        <div className={styles.spinner} />
                        <p>Generating answer from document context...</p>
                      </div>
                    )}

                    {askResult && !isAsking && (
                      <div className={styles.answerBox}>
                        <div className={styles.answerBox__header}>
                          <Sparkles size={14} />
                          <span>AI Answer</span>
                        </div>

                        <RagAnswerBody>{askResult.answer}</RagAnswerBody>

                        {askResult.citations && askResult.citations.length > 0 && (
                          <div className={styles.citationsList}>
                            <span>Citations:</span>
                            {askResult.citations.map((cite, i) => (
                              <span key={i} className={styles.citationItem}>
                                [ref {cite.ref}] (Section {cite.chunkIndex + 1})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 2: Semantic Search */}
                {activeTab === 'search' && (
                  <div className={styles.tabContent}>
                    <p className={styles.tabSubtitle}>
                      Search passages using vector cosine similarity to locate
                      relevant excerpts.
                    </p>

                    <form
                      onSubmit={handleSearchSubmit}
                      className={styles.queryForm}
                    >
                      <input
                        type='text'
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        placeholder='Search concepts or phrases in this document…'
                        className={styles.queryInput}
                        disabled={isSearching}
                      />
                      <button
                        type='submit'
                        className={styles.actionBtn}
                        disabled={isSearching || !searchQuery.trim()}
                      >
                        <Search size={16} />
                        <span>{isSearching ? 'Searching...' : 'Search'}</span>
                      </button>
                    </form>

                    {searchError && (
                      <div className={styles.uploadError}>
                        <AlertCircle size={16} />
                        <span>{searchError}</span>
                      </div>
                    )}

                    {isSearching && (
                      <div className={styles.loadingContainer}>
                        <div className={styles.spinner} />
                        <p>Searching document passages...</p>
                      </div>
                    )}

                    {searchResults && !isSearching && (
                      <div className={styles.excerptsList}>
                        {searchResults.length === 0 ? (
                          <p className={styles.emptyList}>
                            No matching excerpts found for your search query.
                          </p>
                        ) : (
                          searchResults.map((item, idx) => (
                            <div key={idx} className={styles.excerptCard}>
                              <div className={styles.excerptCard__header}>
                                <span className={styles.excerptCard__chunk}>
                                  Section {item.chunkIndex + 1}
                                </span>
                                <span className={styles.excerptCard__score}>
                                  {Math.round(item.score * 100)}% match
                                </span>
                              </div>
                              <p className={styles.excerptCard__text}>
                                {item.excerpt}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 3: PDF Preview */}
                {activeTab === 'preview' && (
                  <div className={styles.tabContent}>
                    {isLoadingPreview ? (
                      <div className={styles.loadingContainer}>
                        <div className={styles.spinner} />
                        <p>Loading PDF preview...</p>
                      </div>
                    ) : previewError ? (
                      <div className={styles.uploadError}>
                        <AlertCircle size={16} />
                        <span>{previewError}</span>
                      </div>
                    ) : previewUrl ? (
                      <div className={styles.iframeWrap}>
                        <iframe
                          src={previewUrl}
                          title={activeDoc.title}
                          className={styles.pdfIframe}
                        />
                      </div>
                    ) : null}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
