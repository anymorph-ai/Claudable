"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import Image from 'next/image';
import {
  ArrowUp,
  Brain,
  Check,
  ChevronDown,
  ImagePlus,
  Loader2,
  MessageSquare,
  MousePointerClick,
  Square,
  Wrench,
  X,
} from 'lucide-react';
import { ACTIVE_CLI_ICON_MAP, type ActiveCliId } from '@/lib/utils/cliOptions';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? '';

interface UploadedImage {
  id: string;
  filename: string;
  path: string;
  url: string;
  assetUrl?: string;
   publicUrl?: string;
}

interface ModelPickerOption {
  id: string;
  name: string;
  cli: string;
  cliName: string;
  available: boolean;
}

interface CliPickerOption {
  id: string;
  name: string;
  available: boolean;
}

export interface SelectedPreviewElement {
  tag: string;
  id?: string;
  className?: string;
  text?: string;
  selector: string;
  route?: string;
}

interface ChatInputProps {
  onSendMessage: (message: string, images?: UploadedImage[]) => void;
  onStop?: () => void;
  disabled?: boolean;
  placeholder?: string;
  mode?: 'act' | 'chat';
  onModeChange?: (mode: 'act' | 'chat') => void;
  projectId?: string;
  preferredCli?: string;
  selectedModel?: string;
  thinkingMode?: boolean;
  onThinkingModeChange?: (enabled: boolean) => void;
  modelOptions?: ModelPickerOption[];
  onModelChange?: (option: ModelPickerOption) => void;
  modelChangeDisabled?: boolean;
  cliOptions?: CliPickerOption[];
  onCliChange?: (cliId: string) => void;
  cliChangeDisabled?: boolean;
  isRunning?: boolean;
  selectedElement?: SelectedPreviewElement | null;
  onClearSelectedElement?: () => void;
}

export default function ChatInput({
  onSendMessage,
  onStop,
  disabled = false,
  placeholder = "Ask Claudable...",
  mode = 'act',
  onModeChange,
  projectId,
  preferredCli = 'claude',
  selectedModel = '',
  thinkingMode = false,
  onThinkingModeChange,
  modelOptions = [],
  onModelChange,
  modelChangeDisabled = false,
  cliOptions = [],
  onCliChange,
  cliChangeDisabled = false,
  isRunning = false,
  selectedElement = null,
  onClearSelectedElement,
}: ChatInputProps) {
  const [message, setMessage] = useState('');
  const [uploadedImages, setUploadedImages] = useState<UploadedImage[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const submissionLockRef = useRef(false);
  const promptHistoryRef = useRef<string[]>([]);
  const historyIndexRef = useRef<number>(-1);
  const draftBeforeHistoryRef = useRef<string>('');
  const supportsImageUpload = preferredCli !== 'cursor' && preferredCli !== 'qwen' && preferredCli !== 'glm';
  const showThinkingToggle = preferredCli === 'claude' && typeof onThinkingModeChange === 'function';

  const modelOptionsForCli = useMemo(
    () => modelOptions.filter(option => option.cli === preferredCli),
    [modelOptions, preferredCli]
  );

  const selectedModelValue = useMemo(() => {
    return modelOptionsForCli.some(opt => opt.id === selectedModel) ? selectedModel : '';
  }, [modelOptionsForCli, selectedModel]);

  const selectedCliOption = cliOptions.find(option => option.id === preferredCli);
  const pickerLabel =
    modelOptionsForCli.find(option => option.id === selectedModelValue)?.name ??
    selectedCliOption?.name ??
    preferredCli;
  const isPickerDisabled =
    (cliChangeDisabled || !onCliChange) && (modelChangeDisabled || !onModelChange);

  // Close the agent and model menu on outside click or Escape
  useEffect(() => {
    if (!isPickerOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setIsPickerOpen(false);
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsPickerOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPickerOpen]);

  useEffect(() => {
    if (!disabled && !cliChangeDisabled && !modelChangeDisabled) {
      textareaRef.current?.focus();
    }
  }, [disabled, cliChangeDisabled, modelChangeDisabled]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
    }

    // Prevent multiple submissions with both state and ref locks
    if (isSubmitting || disabled || isUploading || isRunning || submissionLockRef.current) {
      return;
    }

    if (!message.trim() && uploadedImages.length === 0) {
      return;
    }

    // Set both state and ref locks immediately
    setIsSubmitting(true);
    submissionLockRef.current = true;

    try {
      const trimmedMessage = message.trim();
      if (trimmedMessage) {
        const hist = promptHistoryRef.current;
        if (hist[hist.length - 1] !== trimmedMessage) {
          hist.push(trimmedMessage);
          if (hist.length > 50) hist.shift();
        }
      }
      historyIndexRef.current = -1;
      draftBeforeHistoryRef.current = '';
      // Send message and images separately - unified_manager will add image references
      onSendMessage(trimmedMessage, uploadedImages);
      setMessage('');
      setUploadedImages([]);
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    } finally {
      // Reset submission locks after a reasonable delay
      setTimeout(() => {
        setIsSubmitting(false);
        submissionLockRef.current = false;
      }, 200);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (!e.shiftKey || e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      // Check all locks before submitting
      if (!isSubmitting && !disabled && !isUploading && !isRunning && !submissionLockRef.current && (message.trim() || uploadedImages.length > 0)) {
        handleSubmit();
      }
      return;
    }

    // Terminal/Lovable-style prompt history navigation with ArrowUp / ArrowDown
    const history = promptHistoryRef.current;
    if (history.length === 0) return;

    const el = e.currentTarget;
    const isAtStart = el.selectionStart === 0 && el.selectionEnd === 0;
    const isAtEnd = el.selectionStart === message.length && el.selectionEnd === message.length;

    if (e.key === 'ArrowUp' && isAtStart && !message.includes('\n')) {
      e.preventDefault();
      if (historyIndexRef.current === -1) {
        draftBeforeHistoryRef.current = message;
        historyIndexRef.current = history.length - 1;
      } else if (historyIndexRef.current > 0) {
        historyIndexRef.current -= 1;
      }
      setMessage(history[historyIndexRef.current] ?? '');
    } else if (e.key === 'ArrowDown' && isAtEnd && historyIndexRef.current !== -1) {
      e.preventDefault();
      if (historyIndexRef.current < history.length - 1) {
        historyIndexRef.current += 1;
        setMessage(history[historyIndexRef.current] ?? '');
      } else {
        historyIndexRef.current = -1;
        setMessage(draftBeforeHistoryRef.current);
      }
    }
  };

  const adjustTextareaHeight = () => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = 'auto';
      const scrollHeight = textarea.scrollHeight;
      textarea.style.height = `${Math.min(scrollHeight, 200)}px`;
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    console.log('📸 File input change event triggered:', {
      hasFiles: !!e.target.files,
      fileCount: e.target.files?.length || 0,
      files: Array.from(e.target.files || []).map(f => ({
        name: f.name,
        size: f.size,
        type: f.type,
        lastModified: f.lastModified
      }))
    });

    const files = e.target.files;
    if (!files) {
      console.log('📸 No files selected');
      return;
    }

    console.log('📸 Calling handleFiles with files');
    await handleFiles(files);
  };

  const removeImage = (id: string) => {
    setUploadedImages(prev => {
      const imageToRemove = prev.find(img => img.id === id);
      if (imageToRemove) {
        URL.revokeObjectURL(imageToRemove.url);
      }
      return prev.filter(img => img.id !== id);
    });
  };

  // Handle files (for both drag drop and file input)
  const handleFiles = useCallback(async (files: FileList) => {
    if (!projectId) {
      console.error('❌ No project ID available for image upload');
      alert('No project selected. Please choose a project first.');
      return;
    }

    if (!supportsImageUpload) {
      console.error('❌ Current CLI does not support image upload:', preferredCli);
      alert(`Only Claude CLI supports image uploads.\nCurrent CLI: ${preferredCli}\nSwitch to Claude CLI.`);
      return;
    }

    console.log('📸 Starting image upload process:', {
      projectId,
      cli: preferredCli,
      fileCount: files.length
    });

    setIsUploading(true);

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];

        // Check if file is an image
        if (!file.type.startsWith('image/')) {
          console.warn(`⚠️ Skipping non-image file: ${file.name}, type: ${file.type}`);
          continue;
        }

        console.log(`📸 Uploading image ${i + 1}/${files.length}:`, file.name);

        const formData = new FormData();
        formData.append('file', file);

        const response = await fetch(`${API_BASE}/api/assets/${projectId}/upload`, {
          method: 'POST',
          body: formData
        });

        if (!response.ok) {
          const errorText = await response.text();
          console.error(`❌ Upload failed for ${file.name}:`, response.status, errorText);
          throw new Error(`Failed to upload ${file.name}: ${response.status} ${errorText}`);
        }

        const result = await response.json();
        console.log('✅ Image upload successful:', result);
        const imageUrl = URL.createObjectURL(file);

        const newImage: UploadedImage = {
          id: crypto.randomUUID(),
          filename: result.filename,
          path: result.absolute_path,
          url: imageUrl,
          assetUrl: `/api/assets/${projectId}/${result.filename}`,
          publicUrl: typeof result.public_url === 'string' ? result.public_url : undefined
        };

        console.log('📸 Created UploadedImage object:', newImage);
        setUploadedImages(prev => {
          const updatedImages = [...prev, newImage];
          console.log('📸 Updated uploadedImages state:', {
            totalCount: updatedImages.length,
            images: updatedImages.map(img => ({
              id: img.id,
              filename: img.filename,
              hasPath: !!img.path,
              hasAssetUrl: !!img.assetUrl,
              hasPublicUrl: !!img.publicUrl
            }))
          });
          return updatedImages;
        });
      }
    } catch (error) {
      console.error('❌ Image upload failed:', error);
      alert('Image upload failed. Please try again.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, [projectId, supportsImageUpload, preferredCli]);

  useEffect(() => {
    adjustTextareaHeight();
  }, [message]);

  // Handle clipboard paste for images
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (!projectId || !supportsImageUpload) return;
      
      const items = e.clipboardData?.items;
      if (!items) return;
      
      const imageFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            imageFiles.push(file);
          }
        }
      }
      
      if (imageFiles.length > 0) {
        e.preventDefault();
        const fileList = {
          length: imageFiles.length,
          item: (index: number) => imageFiles[index],
          [Symbol.iterator]: function* () {
            for (let i = 0; i < imageFiles.length; i++) {
              yield imageFiles[i];
            }
          }
        } as FileList;
        
        // Convert to FileList-like object
        Object.defineProperty(fileList, 'length', { value: imageFiles.length });
        imageFiles.forEach((file, index) => {
          Object.defineProperty(fileList, index, { value: file });
        });
        
        handleFiles(fileList);
      }
    };
    
    document.addEventListener('paste', handlePaste);
    
    return () => {
      document.removeEventListener('paste', handlePaste);
    };
  }, [projectId, supportsImageUpload, handleFiles]);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    console.log('📸 Drag enter event triggered:', { projectId, supportsImageUpload });
    if (projectId && supportsImageUpload) {
      setIsDragOver(true);
    } else {
      console.log('📸 Drag enter ignored: missing projectId or unsupported CLI');
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragOver(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (projectId && supportsImageUpload) {
      e.dataTransfer.dropEffect = 'copy';
    } else {
      e.dataTransfer.dropEffect = 'none';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    console.log('📸 Drop event triggered:', {
      hasFiles: !!e.dataTransfer.files,
      fileCount: e.dataTransfer.files?.length || 0,
      projectId,
      supportsImageUpload,
      files: Array.from(e.dataTransfer.files || []).map(f => ({
        name: f.name,
        size: f.size,
        type: f.type
      }))
    });

    if (!projectId || !supportsImageUpload) {
      console.log('📸 Drop event blocked: missing projectId or unsupported CLI');
      return;
    }

    const files = e.dataTransfer.files;
    if (files.length > 0) {
      console.log('📸 Calling handleFiles with dropped files');
      handleFiles(files);
    } else {
      console.log('📸 No files in drop event');
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className={`relative rounded-2xl border bg-white shadow-sm transition-[border-color,box-shadow] duration-150 ${
        isDragOver
          ? 'border-brand-400 ring-4 ring-brand-500/15'
          : 'border-gray-200 focus-within:border-gray-300 focus-within:shadow-composer'
      }`}
    >
      {/* Drag & Drop Overlay */}
      {isDragOver && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-brand-400 bg-brand-50/95">
          <ImagePlus className="h-5 w-5 text-brand-600" />
          <p className="text-sm font-semibold text-brand-700">Drop images here</p>
          <p className="text-xs text-brand-600">Supports: JPG, PNG, GIF, WEBP</p>
        </div>
      )}

      {(selectedElement || uploadedImages.length > 0) && (
        <div className="space-y-2 px-3 pt-3">
          {selectedElement && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-xs text-brand-800">
              <div className="flex min-w-0 items-center gap-1.5">
                <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                <span className="shrink-0 font-mono font-medium">&lt;{selectedElement.tag}&gt;</span>
                <span className="truncate text-brand-700/80" title={selectedElement.selector}>
                  {selectedElement.text ? `"${selectedElement.text}"` : selectedElement.selector}
                </span>
              </div>
              {onClearSelectedElement && (
                <button
                  type="button"
                  onClick={onClearSelectedElement}
                  className="shrink-0 rounded p-0.5 text-brand-600 transition-colors hover:bg-brand-100 hover:text-brand-800"
                  title="Clear selected element"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {uploadedImages.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {uploadedImages.map((image) => (
                <div key={image.id} className="group relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={image.url}
                    alt={image.filename}
                    title={image.filename}
                    className="h-14 w-14 rounded-lg border border-gray-200 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removeImage(image.id)}
                    className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-gray-900 text-white opacity-0 shadow transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                    title="Remove image"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <textarea
        ref={textareaRef}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        onKeyDown={handleKeyDown}
        className="block min-h-[56px] w-full resize-none bg-transparent px-4 pt-3 text-[15px] leading-6 text-gray-900 placeholder:text-gray-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
        id="chatinput"
        rows={2}
        placeholder={placeholder}
        disabled={isUploading || isSubmitting}
      />

      <div className="flex items-center gap-1 px-2 pb-2 pt-1">
        {projectId && (
          supportsImageUpload ? (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading || disabled}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-50"
                title="Upload images"
              >
                {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleImageUpload}
                disabled={isUploading || disabled}
                className="hidden"
              />
            </>
          ) : (
            <span
              className="flex h-8 w-8 shrink-0 cursor-not-allowed items-center justify-center rounded-lg text-gray-300"
              title={
                preferredCli === 'qwen'
                  ? 'Qwen Coder does not support image input. Please use Claude CLI.'
                  : preferredCli === 'cursor'
                  ? 'Cursor CLI does not support image input. Please use Claude CLI.'
                  : 'GLM CLI supports text only. Please use Claude CLI.'
              }
            >
              <ImagePlus className="h-4 w-4" />
            </span>
          )
        )}

        <div className="flex shrink-0 items-center rounded-lg bg-gray-100 p-0.5">
          <button
            type="button"
            onClick={() => onModeChange?.('act')}
            aria-pressed={mode === 'act'}
            className={`flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors ${
              mode === 'act'
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-800'
            }`}
            title="Act Mode: AI can modify code and create/delete files"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Act</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange?.('chat')}
            aria-pressed={mode === 'chat'}
            className={`flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors ${
              mode === 'chat'
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-800'
            }`}
            title="Chat Mode: AI provides answers without modifying code"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Chat</span>
          </button>
        </div>

        {showThinkingToggle && (
          <button
            type="button"
            onClick={() => onThinkingModeChange?.(!thinkingMode)}
            aria-pressed={thinkingMode}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
              thinkingMode
                ? 'bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200'
                : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800'
            }`}
            title="Extended Thinking: deeper reasoning for complex architecture & debugging"
            aria-label="Extended thinking"
          >
            <Brain className="h-4 w-4" />
          </button>
        )}

        <div className="ml-auto flex min-w-0 items-center gap-1">
          {/* Agent and model menu */}
          <div className="relative min-w-0 max-w-[180px]" ref={pickerRef}>
            <button
              type="button"
              onClick={() => setIsPickerOpen((open) => !open)}
              disabled={isPickerDisabled}
              aria-haspopup="menu"
              aria-expanded={isPickerOpen}
              className="flex h-8 min-w-0 max-w-full items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-50"
              title={`${selectedCliOption?.name ?? preferredCli} · ${pickerLabel}`}
            >
              <Image
                src={ACTIVE_CLI_ICON_MAP[preferredCli as ActiveCliId] ?? '/claude.png'}
                alt=""
                width={14}
                height={14}
                className="h-3.5 w-3.5 shrink-0 object-contain"
              />
              <span className="min-w-0 truncate">{pickerLabel}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-400" />
            </button>

            {isPickerOpen && (
              <div role="menu" className="absolute bottom-full right-0 z-50 mb-2 max-h-[420px] w-64 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-popover">
                <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-gray-500">Agent</p>
                {cliOptions.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={option.id === preferredCli}
                    disabled={!option.available || cliChangeDisabled || !onCliChange}
                    onClick={() => {
                      onCliChange?.(option.id);
                      requestAnimationFrame(() => textareaRef.current?.focus());
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm text-gray-800 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                  >
                    <Image
                      src={ACTIVE_CLI_ICON_MAP[option.id as ActiveCliId] ?? '/claude.png'}
                      alt=""
                      width={16}
                      height={16}
                      className="h-4 w-4 shrink-0 object-contain"
                    />
                    <span className="flex-1 truncate">{option.name}</span>
                    {option.id === preferredCli ? (
                      <Check className="h-4 w-4 shrink-0 text-gray-900" />
                    ) : !option.available ? (
                      <span className="shrink-0 text-xs text-gray-400">Unavailable</span>
                    ) : null}
                  </button>
                ))}

                <div className="mx-1 my-1 h-px bg-gray-100" />

                <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-gray-500">Model</p>
                {modelOptionsForCli.length === 0 ? (
                  <p className="px-2.5 py-1.5 text-sm text-gray-500">No models available</p>
                ) : (
                  modelOptionsForCli.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={option.id === selectedModelValue}
                      disabled={!option.available || modelChangeDisabled || !onModelChange}
                      onClick={() => {
                        onModelChange?.(option);
                        setIsPickerOpen(false);
                        requestAnimationFrame(() => textareaRef.current?.focus());
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm text-gray-800 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                    >
                      <span className="flex-1 truncate">{option.name}</span>
                      {option.id === selectedModelValue ? (
                        <Check className="h-4 w-4 shrink-0 text-gray-900" />
                      ) : !option.available ? (
                        <span className="shrink-0 text-xs text-gray-400">Unavailable</span>
                      ) : null}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {isRunning && onStop ? (
            <button
              id="chatinput-stop-message-button"
              type="button"
              onClick={onStop}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gray-900 text-white transition-colors hover:bg-red-600"
              title="Stop generation"
              aria-label="Stop generation"
            >
              <Square className="h-3 w-3 fill-current" />
            </button>
          ) : (
            <button
              id="chatinput-send-message-button"
              type="submit"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gray-900 text-white transition-colors hover:bg-gray-700 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
              disabled={disabled || isSubmitting || isUploading || (!message.trim() && uploadedImages.length === 0) || isRunning}
              aria-label="Send message"
            >
              <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
