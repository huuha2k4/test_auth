import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarDays,
  Code2,
  History,
  ImagePlus,
  Lightbulb,
  LoaderCircle,
  PanelLeftOpen,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AI_IMAGE_LIMITS,
  cancelAiImageUpload,
  cleanupAiUploads,
  createAiConversation,
  deleteAiConversation,
  getAiConversation,
  listAiConversations,
  listAiMessages,
  listAiModels,
  parseAiError,
  pinAiConversation,
  prepareAiImageUpload,
  putPresignedImage,
  retryAiMessage,
  sendAiMessage,
  updateAiConversation,
} from './ai-api';
import type { AiConversation, AiMessage, AiModel } from './ai-api';
import { prepareImageForUpload } from './ai-image-utils';
import type { PreparedLocalImage } from './ai-image-utils';
import { AiMessageItem } from './ai-message-list';
import {
  AiConversationSidebar,
  DeleteConversationDialog,
  RenameConversationDialog,
} from './ai-sidebar';
import './ai.css';

const SUGGESTED_PROMPTS = [
  {
    icon: Code2,
    title: 'Giải thích đoạn code',
    subtitle: 'Phân tích logic và gợi ý tối ưu',
    prompt: 'Hãy giải thích chi tiết đoạn code sau và gợi ý cách tối ưu nếu có:',
  },
  {
    icon: BookOpen,
    title: 'Tìm hiểu kiến thức mới',
    subtitle: 'Tóm tắt dễ hiểu kèm ví dụ thực tế',
    prompt: 'Hãy giải thích ngắn gọn, dễ hiểu kèm ví dụ thực tế về chủ đề:',
  },
  {
    icon: CalendarDays,
    title: 'Lên kế hoạch học tập',
    subtitle: 'Chia lộ trình rõ ràng theo từng bước',
    prompt: 'Hãy giúp tôi lập kế hoạch học tập chi tiết theo từng tuần cho mục tiêu:',
  },
  {
    icon: Lightbulb,
    title: 'Giải quyết vấn đề',
    subtitle: 'Tìm nguyên nhân và hướng xử lý',
    prompt: 'Tôi đang gặp vấn đề sau, hãy phân tích nguyên nhân và đề xuất cách xử lý:',
  },
];

const mobileQuery = window.matchMedia('(max-width: 900px)');

function subscribeMobile(cb: () => void) {
  mobileQuery.addEventListener('change', cb);
  return () => mobileQuery.removeEventListener('change', cb);
}

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function sortMessagesAsc(items: AiMessage[]): AiMessage[] {
  return [...items].sort((a, b) => {
    const diff = BigInt(a.sequenceNo) - BigInt(b.sequenceNo);
    return diff < 0n ? -1 : diff > 0n ? 1 : 0;
  });
}

function mergeMessages(existing: AiMessage[], incoming: AiMessage[]): AiMessage[] {
  const map = new Map<string, AiMessage>();
  for (const m of existing) map.set(m.id, m);
  for (const m of incoming) map.set(m.id, m);
  return sortMessagesAsc(Array.from(map.values()));
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx]);
    }
  });
  await Promise.all(workers);
}

type CachedHistory = {
  items: AiMessage[];
  total: number;
  page: number;
};

type DraftImageStatus = 'preparing' | 'ready' | 'uploading' | 'uploaded' | 'error';

type DraftImage = {
  localId: string;
  fileName: string;
  previewUrl: string;
  status: DraftImageStatus;
  prepared?: PreparedLocalImage;
  uploadId?: string;
  conversationId?: string;
  error?: string;
};

type SendPhase = 'preparing' | 'uploading' | 'analyzing' | 'thinking';

type FailedSendRetry = {
  conversationId: string;
  content: string;
  uploadIds: string[];
  idempotencyKey: string;
  errorMessage: string;
};

export default function AiPage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();

  return (
    <AiChat
      conversationId={conversationId}
      onConversationChange={(id, replace) => navigate(id ? `/ai/${id}` : '/ai', { replace })}
    />
  );
}

export function AiChat({
  conversationId,
  onConversationChange,
  compact = false,
  visible = true,
}: {
  conversationId?: string;
  onConversationChange: (id: string | undefined, replace?: boolean) => void;
  compact?: boolean;
  visible?: boolean;
}) {
  const isMobile = useSyncExternalStore(subscribeMobile, () => mobileQuery.matches);
  const usesHistoryDrawer = compact || isMobile;
  const ChatTitle = compact ? 'h3' : 'h1';

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [models, setModels] = useState<AiModel[]>([]);
  const [selectedModel, setSelectedModel] = useState('');
  const [modelsError, setModelsError] = useState('');

  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [convTotal, setConvTotal] = useState(0);
  const [convPage, setConvPage] = useState(1);
  const [convLoading, setConvLoading] = useState(true);
  const [convLoadingMore, setConvLoadingMore] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  const [activeConv, setActiveConv] = useState<AiConversation | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [msgTotal, setMsgTotal] = useState(0);
  const [msgPage, setMsgPage] = useState(1);
  const [msgLoading, setMsgLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [msgError, setMsgError] = useState('');

  const [sendPhaseByConv, setSendPhaseByConv] = useState<Record<string, SendPhase>>({});
  const [retryingMsgId, setRetryingMsgId] = useState<string | null>(null);
  const [retryDisabledByMsg, setRetryDisabledByMsg] = useState<Record<string, string>>({});
  const [failedSend, setFailedSend] = useState<FailedSendRetry | null>(null);

  const [prompt, setPrompt] = useState('');
  const [draftImages, setDraftImages] = useState<DraftImage[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [optimisticPreviews, setOptimisticPreviews] = useState<Record<string, string[]>>({});

  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [convActionBusy, setConvActionBusy] = useState(false);
  const [renamingConv, setRenamingConv] = useState<AiConversation | null>(null);
  const [deletingConv, setDeletingConv] = useState<AiConversation | null>(null);
  const [modalError, setModalError] = useState('');

  const activeConvIdRef = useRef<string | undefined>(conversationId);
  activeConvIdRef.current = conversationId;

  const draftImagesRef = useRef<DraftImage[]>(draftImages);
  draftImagesRef.current = draftImages;

  const messagesCacheRef = useRef<Map<string, CachedHistory>>(new Map());
  const convCacheRef = useRef<Map<string, AiConversation>>(new Map());
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isNearBottomRef = useRef(true);
  const creatingNewConvRef = useRef(false);
  const dragCounterRef = useRef(0);

  const defaultModelId = models.find((m) => m.isDefault)?.id ?? models[0]?.id ?? '';
  const activeModelObj = models.find((m) => m.id === selectedModel) ?? models.find((m) => m.id === defaultModelId);
  const modelSupportsImages = activeModelObj ? activeModelObj.supportsImages : true;

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = scrollAreaRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  // Cleanup any remaining Object URLs on unmount
  useEffect(() => {
    return () => {
      for (const item of draftImagesRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  // Run upload cleanup once when returning to /ai
  useEffect(() => {
    const controller = new AbortController();
    void cleanupAiUploads(controller.signal).catch(() => {});
    return () => controller.abort();
  }, []);

  // Debounce search
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Fetch models once
  useEffect(() => {
    const controller = new AbortController();
    void listAiModels(controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return;
        setModels(list);
        const def = list.find((m) => m.isDefault)?.id ?? list[0]?.id ?? '';
        setSelectedModel((prev) => prev || def);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setModelsError(parseAiError(err).message);
      });
    return () => controller.abort();
  }, []);

  // Fetch conversations
  const refreshConversations = useCallback(
    async (query = debouncedQuery) => {
      const res = await listAiConversations({ page: 1, limit: 25, q: query || undefined });
      setConversations(res.items);
      setConvTotal(res.total);
      setConvPage(1);
      for (const c of res.items) convCacheRef.current.set(c.id, c);
    },
    [debouncedQuery],
  );

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    setConvLoading(true);
    void listAiConversations({ page: 1, limit: 25, q: debouncedQuery || undefined }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setConversations(res.items);
        setConvTotal(res.total);
        setConvPage(1);
        for (const c of res.items) convCacheRef.current.set(c.id, c);
        setConvLoading(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setConvLoading(false);
      });
    return () => controller.abort();
  }, [debouncedQuery, visible]);

  // Load active conversation + messages
  useEffect(() => {
    setFailedSend(null);
    setMsgError('');

    if (!conversationId) {
      setActiveConv(null);
      setMessages([]);
      setMsgTotal(0);
      setMsgPage(1);
      setMsgLoading(false);
      if (defaultModelId) setSelectedModel(defaultModelId);
      return;
    }

    const cachedConv = convCacheRef.current.get(conversationId) ?? null;
    if (cachedConv) {
      setActiveConv(cachedConv);
      setSelectedModel(cachedConv.model);
    }

    const cachedHistory = messagesCacheRef.current.get(conversationId);
    if (cachedHistory) {
      setMessages(cachedHistory.items);
      setMsgTotal(cachedHistory.total);
      setMsgPage(cachedHistory.page);
      setMsgLoading(false);
    } else {
      setMessages([]);
      setMsgLoading(true);
    }

    const controller = new AbortController();

    void Promise.all([
      getAiConversation(conversationId, controller.signal),
      listAiMessages(conversationId, { page: 1, limit: 25 }, controller.signal),
    ])
      .then(([conv, msgPageRes]) => {
        if (controller.signal.aborted) return;
        convCacheRef.current.set(conv.id, conv);
        setActiveConv(conv);
        setSelectedModel(conv.model);

        const existing = messagesCacheRef.current.get(conversationId)?.items ?? [];
        const inFlight = Boolean(sendPhaseByConv[conversationId]);
        const merged = mergeMessages(inFlight ? existing : [], msgPageRes.items);
        messagesCacheRef.current.set(conversationId, {
          items: merged,
          total: msgPageRes.total,
          page: 1,
        });
        setMessages(merged);
        setMsgTotal(msgPageRes.total);
        setMsgPage(1);
        setMsgLoading(false);
        window.requestAnimationFrame(() => scrollToBottom('auto'));
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setMsgError(parseAiError(err).message);
        setMsgLoading(false);
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  // Auto-resize textarea
  useEffect(() => {
    if (!visible) return;
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [prompt, visible]);

  useEffect(() => {
    if (visible && isNearBottomRef.current) scrollToBottom('auto');
  }, [scrollToBottom, visible]);

  function setConvPhase(convId: string, phase: SendPhase | null) {
    setSendPhaseByConv((prev) => {
      const next = { ...prev };
      if (phase === null) delete next[convId];
      else next[convId] = phase;
      return next;
    });
  }

  function handleScrollArea() {
    const el = scrollAreaRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 80;
    isNearBottomRef.current = nearBottom;
    setShowScrollBottom(!nearBottom);
  }

  async function addImageFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;

    if (!modelSupportsImages) {
      setMsgError('Model hiện tại không hỗ trợ phân tích hình ảnh. Hãy chuyển sang model hỗ trợ ảnh.');
      return;
    }

    setMsgError('');
    const currentCount = draftImagesRef.current.length;
    const remainingSlots = AI_IMAGE_LIMITS.maxCountPerMessage - currentCount;

    if (remainingSlots <= 0) {
      setMsgError(`Mỗi tin nhắn chỉ được đính kèm tối đa ${AI_IMAGE_LIMITS.maxCountPerMessage} ảnh.`);
      return;
    }

    const accepted = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setMsgError(`Chỉ thêm được tối đa ${AI_IMAGE_LIMITS.maxCountPerMessage} ảnh cho mỗi tin nhắn.`);
    }

    const newDrafts: DraftImage[] = accepted.map((file) => ({
      localId: generateUuidV4(),
      fileName: file.name || 'image.png',
      previewUrl: URL.createObjectURL(file),
      status: 'preparing',
    }));

    setDraftImages((prev) => [...prev, ...newDrafts]);

    // Prepare each image on browser without blocking UI
    for (let i = 0; i < accepted.length; i++) {
      const file = accepted[i];
      const draftId = newDrafts[i].localId;
      try {
        const prepared = await prepareImageForUpload(file);
        setDraftImages((prev) =>
          prev.map((item) =>
            item.localId === draftId
              ? { ...item, status: 'ready', prepared, fileName: prepared.fileName, error: undefined }
              : item,
          ),
        );
      } catch (err) {
        const message = parseAiError(err).message;
        setDraftImages((prev) =>
          prev.map((item) =>
            item.localId === draftId ? { ...item, status: 'error', error: message } : item,
          ),
        );
      }
    }
  }

  function removeDraftImage(localId: string) {
    const target = draftImagesRef.current.find((d) => d.localId === localId);
    if (!target) return;

    URL.revokeObjectURL(target.previewUrl);
    setDraftImages((prev) => prev.filter((d) => d.localId !== localId));

    if (target.uploadId && target.conversationId) {
      const { conversationId: cid, uploadId } = target;
      void cancelAiImageUpload(cid, uploadId)
        .then(() => cleanupAiUploads().catch(() => {}))
        .catch(() => {});
    }
  }

  async function handleLoadOlderMessages() {
    if (!conversationId || loadingOlder || messages.length >= msgTotal) return;
    const el = scrollAreaRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    const nextPage = msgPage + 1;
    setLoadingOlder(true);

    try {
      const res = await listAiMessages(conversationId, { page: nextPage, limit: 25 });
      const merged = mergeMessages(messages, res.items);
      messagesCacheRef.current.set(conversationId, {
        items: merged,
        total: res.total,
        page: nextPage,
      });
      if (activeConvIdRef.current === conversationId) {
        setMessages(merged);
        setMsgPage(nextPage);
        setMsgTotal(res.total);
        window.requestAnimationFrame(() => {
          if (el) el.scrollTop = el.scrollHeight - prevHeight;
        });
      }
    } catch (err) {
      setMsgError(parseAiError(err).message);
    } finally {
      setLoadingOlder(false);
    }
  }

  async function handleModelChange(nextModelId: string) {
    setSelectedModel(nextModelId);
    if (!conversationId || !activeConv) return;
    try {
      const updated = await updateAiConversation(conversationId, { model: nextModelId });
      convCacheRef.current.set(updated.id, updated);
      if (activeConvIdRef.current === updated.id) setActiveConv(updated);
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch (err) {
      setMsgError(parseAiError(err).message);
      setSelectedModel(activeConv.model);
    }
  }

  async function executeChatTurn(
    targetConvId: string,
    content: string,
    uploadIds: string[],
    idempotencyKey: string,
    previewUrls: string[],
    isRetrySameTurn = false,
  ) {
    setFailedSend(null);
    setMsgError('');
    setConvPhase(targetConvId, uploadIds.length > 0 ? 'analyzing' : 'thinking');

    const optUserId = `opt-user-${idempotencyKey}`;
    const optModelId = `opt-model-${idempotencyKey}`;

    if (previewUrls.length > 0) {
      setOptimisticPreviews((prev) => ({ ...prev, [optUserId]: previewUrls }));
    }

    if (!isRetrySameTurn) {
      const baseSeq = (() => {
        const cached = messagesCacheRef.current.get(targetConvId)?.items ?? [];
        const last = cached[cached.length - 1];
        return last ? BigInt(last.sequenceNo) : 0n;
      })();

      const optUser: AiMessage = {
        id: optUserId,
        conversationId: targetConvId,
        sequenceNo: String(baseSeq + 1n),
        role: 'user',
        content,
        model: null,
        status: 'completed',
        inputTokens: null,
        outputTokens: null,
        responseTimeMs: null,
        errorCode: null,
        createdAt: new Date().toISOString(),
      };

      const optPending: AiMessage = {
        id: optModelId,
        conversationId: targetConvId,
        sequenceNo: String(baseSeq + 2n),
        role: 'model',
        content: '',
        model: selectedModel || defaultModelId || null,
        status: 'pending',
        inputTokens: null,
        outputTokens: null,
        responseTimeMs: null,
        errorCode: null,
        createdAt: new Date().toISOString(),
      };

      const prevCached = messagesCacheRef.current.get(targetConvId);
      const withOptimistic = mergeMessages(prevCached?.items ?? [], [optUser, optPending]);
      messagesCacheRef.current.set(targetConvId, {
        items: withOptimistic,
        total: (prevCached?.total ?? 0) + 2,
        page: prevCached?.page ?? 1,
      });

      if (activeConvIdRef.current === targetConvId) {
        setMessages(withOptimistic);
        window.requestAnimationFrame(() => scrollToBottom('smooth'));
      }
    }

    try {
      const payload: { content?: string; attachments?: { uploadId: string }[] } = {};
      if (content) payload.content = content;
      if (uploadIds.length > 0) {
        payload.attachments = uploadIds.map((uploadId) => ({ uploadId }));
      }

      const turn = await sendAiMessage(targetConvId, payload, idempotencyKey);
      const cached = messagesCacheRef.current.get(targetConvId);
      const withoutOpt = (cached?.items ?? []).filter((m) => m.id !== optUserId && m.id !== optModelId);
      const synced = mergeMessages(withoutOpt, [turn.userMessage, turn.assistantMessage]);

      messagesCacheRef.current.set(targetConvId, {
        items: synced,
        total: Math.max(cached?.total ?? 0, synced.length),
        page: cached?.page ?? 1,
      });

      if (activeConvIdRef.current === targetConvId) {
        setMessages(synced);
        if (isNearBottomRef.current) {
          window.requestAnimationFrame(() => scrollToBottom('smooth'));
        }
      }

      // Revoke optimistic preview URLs once real message & attachments are synced
      for (const u of previewUrls) URL.revokeObjectURL(u);
      setOptimisticPreviews((prev) => {
        const next = { ...prev };
        delete next[optUserId];
        return next;
      });

      void getAiConversation(targetConvId)
        .then((conv) => {
          convCacheRef.current.set(conv.id, conv);
          if (activeConvIdRef.current === conv.id) setActiveConv(conv);
          void refreshConversations();
        })
        .catch(() => {});
    } catch (err) {
      const info = parseAiError(err);
      const cached = messagesCacheRef.current.get(targetConvId);
      const withoutPending = (cached?.items ?? []).filter((m) => m.id !== optModelId);

      if (info.code === 'AI_TURN_IN_PROGRESS') {
        try {
          const latest = await listAiMessages(targetConvId, { page: 1, limit: 25 });
          messagesCacheRef.current.set(targetConvId, {
            items: sortMessagesAsc(latest.items),
            total: latest.total,
            page: 1,
          });
          if (activeConvIdRef.current === targetConvId) setMessages(sortMessagesAsc(latest.items));
        } catch {
          // ignore
        }
      } else if (info.code === 'NETWORK_ERROR' || info.code === 'AI_GEMINI_TIMEOUT') {
        // Keep attached images & allow retrying with same Idempotency-Key
        messagesCacheRef.current.set(targetConvId, {
          items: withoutPending,
          total: cached?.total ?? withoutPending.length,
          page: cached?.page ?? 1,
        });
        if (activeConvIdRef.current === targetConvId) {
          setMessages(withoutPending);
          setFailedSend({
            conversationId: targetConvId,
            content,
            uploadIds,
            idempotencyKey,
            errorMessage: info.message,
          });
        }
      } else {
        const withoutOpt = (cached?.items ?? []).filter((m) => m.id !== optUserId && m.id !== optModelId);
        messagesCacheRef.current.set(targetConvId, {
          items: withoutOpt,
          total: Math.max(0, (cached?.total ?? 2) - 2),
          page: cached?.page ?? 1,
        });
        if (activeConvIdRef.current === targetConvId) {
          setMessages(withoutOpt);
          if (content) setPrompt(content);
          setMsgError(info.message);
        }
      }
    } finally {
      setConvPhase(targetConvId, null);
    }
  }

  async function handleSend() {
    const trimmed = prompt.trim();
    const currentDrafts = draftImagesRef.current;

    if ((!trimmed && currentDrafts.length === 0) || creatingNewConvRef.current) return;
    if (conversationId && sendPhaseByConv[conversationId]) return;

    if (currentDrafts.some((d) => d.status === 'preparing')) {
      setMsgError('Đang xử lý ảnh, vui lòng đợi trong giây lát…');
      return;
    }

    if (currentDrafts.some((d) => d.status === 'error' && !d.uploadId)) {
      setMsgError('Có ảnh bị lỗi. Vui lòng xóa ảnh lỗi hoặc thử lại trước khi gửi.');
      return;
    }

    if (currentDrafts.length > 0 && !modelSupportsImages) {
      setMsgError('Model hiện tại không hỗ trợ phân tích hình ảnh. Hãy chuyển sang model hỗ trợ ảnh.');
      return;
    }

    const totalBytes = currentDrafts.reduce((sum, d) => sum + (d.prepared?.fileSize ?? 0), 0);
    if (totalBytes > AI_IMAGE_LIMITS.maxBytesPerMessage) {
      setMsgError('Tổng dung lượng ảnh vượt quá giới hạn 8 MB cho mỗi tin nhắn.');
      return;
    }

    let targetId = conversationId;
    if (!targetId) {
      creatingNewConvRef.current = true;
      try {
        const created = await createAiConversation({
          model: selectedModel || defaultModelId || undefined,
        });
        convCacheRef.current.set(created.id, created);
        setConversations((prev) => [created, ...prev]);
        setActiveConv(created);
        targetId = created.id;
        activeConvIdRef.current = created.id;
        onConversationChange(created.id, true);
      } catch (err) {
        setMsgError(parseAiError(err).message);
        creatingNewConvRef.current = false;
        return;
      } finally {
        creatingNewConvRef.current = false;
      }
    }

    // Step 6-8: Upload images directly to Tigris (max 2 concurrent) only when sending
    const uploadedIds: string[] = [];
    if (currentDrafts.length > 0) {
      setConvPhase(targetId, 'uploading');
      const uploadMap = new Map<string, string>();
      let uploadFailed = false;

      await runWithConcurrency(currentDrafts, 2, async (draft) => {
        if (draft.status === 'uploaded' && draft.uploadId && draft.conversationId === targetId) {
          uploadMap.set(draft.localId, draft.uploadId);
          return;
        }
        if (!draft.prepared) {
          uploadFailed = true;
          return;
        }

        setDraftImages((prev) =>
          prev.map((d) => (d.localId === draft.localId ? { ...d, status: 'uploading', error: undefined } : d)),
        );

        try {
          const preparedUpload = await prepareAiImageUpload(targetId!, {
            fileName: draft.prepared.fileName,
            mimeType: draft.prepared.mimeType,
            fileSize: draft.prepared.fileSize,
          });
          await putPresignedImage(preparedUpload, draft.prepared.blob);

          uploadMap.set(draft.localId, preparedUpload.uploadId);
          setDraftImages((prev) =>
            prev.map((d) =>
              d.localId === draft.localId
                ? {
                    ...d,
                    status: 'uploaded',
                    uploadId: preparedUpload.uploadId,
                    conversationId: targetId,
                    error: undefined,
                  }
                : d,
            ),
          );
        } catch (err) {
          uploadFailed = true;
          const message = parseAiError(err).message;
          setDraftImages((prev) =>
            prev.map((d) => (d.localId === draft.localId ? { ...d, status: 'error', error: message } : d)),
          );
        }
      });

      if (uploadFailed) {
        setConvPhase(targetId, null);
        setMsgError('Một số ảnh chưa tải lên được. Bạn có thể bấm gửi lại hoặc xóa ảnh lỗi.');
        return;
      }

      for (const draft of currentDrafts) {
        const uid = uploadMap.get(draft.localId);
        if (uid) uploadedIds.push(uid);
      }
    }

    const idempotencyKey = generateUuidV4();
    const previewUrls = currentDrafts.map((d) => d.previewUrl);
    setPrompt('');
    setDraftImages([]);

    await executeChatTurn(targetId, trimmed, uploadedIds, idempotencyKey, previewUrls, false);
  }

  async function handleRetryFailedModelMessage(messageId: string) {
    if (!conversationId || retryingMsgId) return;
    setRetryingMsgId(messageId);
    setMsgError('');

    try {
      const turn = await retryAiMessage(conversationId, messageId);
      const cached = messagesCacheRef.current.get(conversationId);
      const synced = mergeMessages(cached?.items ?? [], [turn.userMessage, turn.assistantMessage]);
      messagesCacheRef.current.set(conversationId, {
        items: synced,
        total: Math.max(cached?.total ?? 0, synced.length),
        page: cached?.page ?? 1,
      });
      if (activeConvIdRef.current === conversationId) {
        setMessages(synced);
      }
    } catch (err) {
      const info = parseAiError(err);
      if (info.code === 'AI_RETRY_NOT_AVAILABLE' || info.status === 409) {
        setRetryDisabledByMsg((prev) => ({
          ...prev,
          [messageId]: info.message,
        }));
      } else {
        setMsgError(info.message);
      }
    } finally {
      setRetryingMsgId(null);
    }
  }

  const currentPhase = conversationId ? sendPhaseByConv[conversationId] : undefined;
  const isCurrentConvSending = Boolean(currentPhase);
  const canSend =
    !isCurrentConvSending &&
    (prompt.trim().length > 0 || draftImages.length > 0) &&
    !draftImages.some((d) => d.status === 'preparing');

  const sidebarNode = (
    <AiConversationSidebar
      conversations={conversations}
      total={convTotal}
      loading={convLoading}
      loadingMore={convLoadingMore}
      activeId={conversationId}
      searchQuery={searchInput}
      busy={convActionBusy}
      isMobile={usesHistoryDrawer}
      onSearchChange={setSearchInput}
      onNewChat={() => {
        setMobileDrawerOpen(false);
        onConversationChange(undefined);
      }}
      onSelectConversation={(id) => {
        setMobileDrawerOpen(false);
        onConversationChange(id);
      }}
      onRename={(conv) => {
        setModalError('');
        setRenamingConv(conv);
      }}
      onTogglePin={(conv) => {
        void (async () => {
          setConvActionBusy(true);
          try {
            const updated = await pinAiConversation(conv.id, !conv.isPinned);
            convCacheRef.current.set(updated.id, updated);
            if (activeConvIdRef.current === updated.id) setActiveConv(updated);
            await refreshConversations();
          } catch (err) {
            setMsgError(parseAiError(err).message);
          } finally {
            setConvActionBusy(false);
          }
        })();
      }}
      onDelete={(conv) => {
        setModalError('');
        setDeletingConv(conv);
      }}
      onLoadMore={() => {
        if (convLoadingMore) return;
        const nextPage = convPage + 1;
        setConvLoadingMore(true);
        void listAiConversations({ page: nextPage, limit: 25, q: debouncedQuery || undefined })
          .then((res) => {
            setConversations((prev) => [...prev, ...res.items]);
            setConvPage(nextPage);
            setConvTotal(res.total);
            for (const c of res.items) convCacheRef.current.set(c.id, c);
          })
          .finally(() => setConvLoadingMore(false));
      }}
      onClose={() => (usesHistoryDrawer ? setMobileDrawerOpen(false) : setSidebarOpen(false))}
    />
  );

  return (
    <div className="ai-workspace">
      {!usesHistoryDrawer && sidebarOpen && <aside className="ai-sidebar">{sidebarNode}</aside>}

      {usesHistoryDrawer && mobileDrawerOpen && (
        <div
          className="ai-drawer-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setMobileDrawerOpen(false);
          }}
        >
          <aside className="ai-sidebar is-drawer" aria-label="Lịch sử hội thoại">
            {sidebarNode}
          </aside>
        </div>
      )}

      <section
        className="ai-chat-main"
        aria-label="Khu vực trò chuyện AI"
        onDragEnter={(event) => {
          if (event.dataTransfer.types.includes('Files')) {
            event.preventDefault();
            dragCounterRef.current += 1;
            setDragOver(true);
          }
        }}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('Files')) {
            event.preventDefault();
          }
        }}
        onDragLeave={() => {
          dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
          if (dragCounterRef.current === 0) setDragOver(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          dragCounterRef.current = 0;
          setDragOver(false);
          if (event.dataTransfer.files?.length) {
            void addImageFiles(event.dataTransfer.files);
          }
        }}
      >
        {dragOver && (
          <div className="ai-drop-overlay" aria-hidden="true">
            <div className="ai-drop-card">
              <ImagePlus size={28} />
              <span>Thả hình ảnh vào đây để đính kèm</span>
              <small>Hỗ trợ JPEG, PNG, WebP · tối đa {AI_IMAGE_LIMITS.maxCountPerMessage} ảnh</small>
            </div>
          </div>
        )}

        <header className="ai-chat-header">
          <div className="ai-chat-header-left">
            {usesHistoryDrawer ? (
              <button
                type="button"
                className="icon-button"
                aria-label="Mở lịch sử hội thoại"
                onClick={() => setMobileDrawerOpen(true)}
              >
                <History size={18} />
              </button>
            ) : (
              !sidebarOpen && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Mở danh sách hội thoại"
                  title="Mở danh sách hội thoại"
                  onClick={() => setSidebarOpen(true)}
                >
                  <PanelLeftOpen size={18} />
                </button>
              )
            )}
            <ChatTitle className="ai-chat-title">{activeConv?.title ?? 'Cuộc trò chuyện mới'}</ChatTitle>
          </div>

          <div className="ai-chat-header-right">
            {models.length > 0 && (
              <select
                className="ai-model-select"
                aria-label="Chọn model AI"
                value={selectedModel}
                disabled={isCurrentConvSending}
                onChange={(event) => void handleModelChange(event.target.value)}
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            )}
          </div>
        </header>

        {modelsError && (
          <div className="ai-inline-alert" role="alert">
            {modelsError}
          </div>
        )}

        <div className="ai-messages-scroll" ref={scrollAreaRef} onScroll={handleScrollArea}>
          {!conversationId && messages.length === 0 ? (
            <div className="ai-empty-welcome">
              <div className="ai-welcome-icon" aria-hidden="true">
                <Sparkles size={24} />
              </div>
              <h2>Hôm nay bạn muốn hỏi gì?</h2>
              {!compact && <p>Trò chuyện, phân tích hình ảnh, học tập và khám phá cùng trợ lý AI.</p>}
              {!compact && <div className="ai-prompt-chips">
                {SUGGESTED_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.title}
                      type="button"
                      className="ai-prompt-chip"
                      onClick={() => {
                        setPrompt(item.prompt);
                        textareaRef.current?.focus();
                      }}
                    >
                      <span className="ai-prompt-chip-icon" aria-hidden="true">
                        <Icon size={17} />
                      </span>
                      <span className="ai-prompt-chip-text">
                        <strong>{item.title}</strong>
                        <small>{item.subtitle}</small>
                      </span>
                    </button>
                  );
                })}
              </div>}
            </div>
          ) : msgLoading ? (
            <div className="ai-center-status" role="status">
              <LoaderCircle size={22} className="spin" />
              <span>Đang tải tin nhắn…</span>
            </div>
          ) : (
            <div className="ai-messages-inner">
              {messages.length < msgTotal && (
                <div className="ai-load-older-wrap">
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={loadingOlder}
                    onClick={() => void handleLoadOlderMessages()}
                  >
                    <RefreshCw size={14} className={loadingOlder ? 'spin' : undefined} />
                    <span>{loadingOlder ? 'Đang tải…' : 'Tải tin nhắn cũ hơn'}</span>
                  </button>
                </div>
              )}

              {messages.map((msg) => (
                <AiMessageItem
                  key={msg.id}
                  message={msg}
                  optimisticImages={optimisticPreviews[msg.id]}
                  pendingLabel={
                    currentPhase === 'analyzing'
                      ? 'AI đang phân tích hình ảnh...'
                      : 'AI đang trả lời...'
                  }
                  retrying={retryingMsgId === msg.id}
                  retryDisabledReason={retryDisabledByMsg[msg.id]}
                  onRetry={(id) => void handleRetryFailedModelMessage(id)}
                />
              ))}

              {failedSend && failedSend.conversationId === conversationId && (
                <div className="ai-failed-send-banner" role="alert">
                  <span>{failedSend.errorMessage}</span>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() =>
                      void executeChatTurn(
                        failedSend.conversationId,
                        failedSend.content,
                        failedSend.uploadIds,
                        failedSend.idempotencyKey,
                        [],
                        true,
                      )
                    }
                  >
                    <RotateCcw size={14} />
                    <span>Gửi lại</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {showScrollBottom && messages.length > 0 && (
          <button
            type="button"
            className="ai-scroll-bottom-btn"
            aria-label="Cuộn xuống tin nhắn mới nhất"
            onClick={() => scrollToBottom('smooth')}
          >
            <ArrowDown size={17} />
          </button>
        )}

        <footer className="ai-composer-wrap">
          {msgError && (
            <div className="ai-composer-error" role="alert">
              <AlertCircle size={15} />
              <span>{msgError}</span>
            </div>
          )}

          {currentPhase === 'uploading' && (
            <div className="ai-composer-status" role="status">
              <LoaderCircle size={14} className="spin" />
              <span>Đang tải ảnh lên...</span>
            </div>
          )}

          <div className="ai-composer-shell">
            {draftImages.length > 0 && (
              <div className="ai-composer-previews" aria-label="Ảnh đã chọn">
                {draftImages.map((img) => (
                  <div key={img.localId} className={`ai-draft-thumb is-${img.status}`}>
                    <img src={img.previewUrl} alt={img.fileName} />

                    {img.status === 'preparing' && (
                      <div className="ai-draft-overlay" title="Đang xử lý ảnh...">
                        <LoaderCircle size={15} className="spin" />
                      </div>
                    )}

                    {img.status === 'uploading' && (
                      <div className="ai-draft-overlay" title="Đang tải ảnh lên...">
                        <LoaderCircle size={15} className="spin" />
                      </div>
                    )}

                    {img.status === 'error' && (
                      <div className="ai-draft-overlay is-error" title={img.error}>
                        <AlertCircle size={15} />
                      </div>
                    )}

                    <button
                      type="button"
                      className="ai-draft-remove"
                      aria-label={`Xóa ${img.fileName}`}
                      title="Xóa ảnh"
                      disabled={isCurrentConvSending}
                      onClick={() => removeDraftImage(img.localId)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form
              className="ai-composer"
              onSubmit={(event) => {
                event.preventDefault();
                void handleSend();
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="sr-only"
                aria-hidden="true"
                tabIndex={-1}
                onChange={(event) => {
                  if (event.target.files?.length) {
                    void addImageFiles(event.target.files);
                  }
                  event.target.value = '';
                }}
              />

              <button
                type="button"
                className="ai-attach-btn"
                disabled={isCurrentConvSending || !modelSupportsImages}
                aria-label="Đính kèm hình ảnh"
                title={
                  modelSupportsImages
                    ? 'Đính kèm hình ảnh (JPEG, PNG, WebP)'
                    : 'Model hiện tại không hỗ trợ hình ảnh'
                }
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip size={18} />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                maxLength={12000}
                placeholder={compact && isMobile ? 'Nhập tin nhắn…' : 'Nhập câu hỏi của bạn...'}
                aria-label="Nhập câu hỏi của bạn"
                value={prompt}
                disabled={isCurrentConvSending}
                onChange={(event) => setPrompt(event.target.value)}
                onPaste={(event) => {
                  const files = event.clipboardData?.files;
                  if (files && files.length > 0) {
                    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
                    if (imageFiles.length > 0) {
                      event.preventDefault();
                      void addImageFiles(imageFiles);
                    }
                  }
                }}
                onKeyDown={(event) => {
                  if (isMobile) return;
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void handleSend();
                  }
                }}
              />

              <button
                type="submit"
                className="ai-send-btn"
                disabled={!canSend}
                aria-label="Gửi câu hỏi"
                title="Gửi câu hỏi"
              >
                {isCurrentConvSending ? <LoaderCircle size={18} className="spin" /> : <ArrowUp size={18} />}
              </button>
            </form>
          </div>
        </footer>
      </section>

      {renamingConv && (
        <RenameConversationDialog
          conversation={renamingConv}
          busy={convActionBusy}
          error={modalError}
          onClose={() => setRenamingConv(null)}
          onSave={async (newTitle) => {
            setConvActionBusy(true);
            setModalError('');
            try {
              const updated = await updateAiConversation(renamingConv.id, { title: newTitle });
              convCacheRef.current.set(updated.id, updated);
              if (activeConvIdRef.current === updated.id) setActiveConv(updated);
              setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
              setRenamingConv(null);
            } catch (err) {
              setModalError(parseAiError(err).message);
            } finally {
              setConvActionBusy(false);
            }
          }}
        />
      )}

      {deletingConv && (
        <DeleteConversationDialog
          conversation={deletingConv}
          busy={convActionBusy}
          error={modalError}
          onClose={() => setDeletingConv(null)}
          onConfirm={async () => {
            setConvActionBusy(true);
            setModalError('');
            try {
              const deletedId = deletingConv.id;
              await deleteAiConversation(deletedId);
              convCacheRef.current.delete(deletedId);
              messagesCacheRef.current.delete(deletedId);
              setConversations((prev) => prev.filter((c) => c.id !== deletedId));
              setDeletingConv(null);
              if (activeConvIdRef.current === deletedId) onConversationChange(undefined, true);
            } catch (err) {
              setModalError(parseAiError(err).message);
            } finally {
              setConvActionBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}
