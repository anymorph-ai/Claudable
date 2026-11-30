"use client";
import { useEffect, useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from 'next/navigation';
import GlobalSettings from '@/components/settings/GlobalSettings';
import { useGlobalSettings } from '@/contexts/GlobalSettingsContext';
import { getDefaultModelForCli, getModelDisplayName } from '@/lib/constants/cliModels';
import { getReasoningEffortLabel } from '@/lib/constants/reasoningEffort';
import Image from 'next/image';
import {
  AlertCircle,
  ArrowUp,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ImagePlus,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { Project as ProjectSummary } from '@/types/project';
import { fetchCliStatusSnapshot, createCliStatusFallback } from '@/hooks/useCLI';
import { useReasoningEffort } from '@/hooks/useReasoningEffort';
import type { CLIStatus } from '@/types/cli';
import {
  ACTIVE_CLI_MODEL_OPTIONS,
  ACTIVE_CLI_OPTIONS,
  ACTIVE_CLI_OPTIONS_MAP,
  DEFAULT_ACTIVE_CLI,
  normalizeModelForCli,
  sanitizeActiveCli,
  type ActiveCliId,
} from '@/lib/utils/cliOptions';

// Ensure fetch is available
const fetchAPI = globalThis.fetch || fetch;

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? '';

const ASSISTANT_OPTIONS = ACTIVE_CLI_OPTIONS.map(({ id, name, icon }) => ({
  id,
  name,
  icon,
}));

const MODEL_OPTIONS_BY_ASSISTANT = ACTIVE_CLI_MODEL_OPTIONS;

const SIDEBAR_STORAGE_KEY = 'claudable:sidebar-open';

// Warm coral glow rising from the bottom of the home stage
const HERO_GLOW = [
  'radial-gradient(70% 60% at 50% 100%, rgba(222, 115, 86, 0.26) 0%, rgba(222, 115, 86, 0.1) 45%, rgba(222, 115, 86, 0) 72%)',
  'radial-gradient(45% 45% at 15% 100%, rgba(239, 176, 154, 0.3) 0%, rgba(239, 176, 154, 0) 70%)',
  'radial-gradient(45% 45% at 85% 100%, rgba(246, 208, 194, 0.45) 0%, rgba(246, 208, 194, 0) 70%)',
].join(', ');

const EXAMPLE_PROMPTS = [
  {
    text: 'Landing Page',
    prompt: 'Build a landing page for Claudable, an open-source app builder that turns a prompt into a Next.js app with Claude Code, Codex, Gemini CLI or OpenCode. Include a hero with one headline and a Get started button, a three-step how it works section, a row of the supported agents, and a footer with GitHub and docs links. It should work on mobile.'
  },
  {
    text: 'Gaming Platform',
    prompt: 'Build a game library site called Lunaris Play. Show featured games at the top, a searchable grid of game cards with genre filters, a game detail page with screenshots and a Play button, and a profile page with recently played games and achievements. Use mock data.'
  },
  {
    text: 'Onboarding Portal',
    prompt: 'Build an onboarding flow for new employees with four steps: Welcome, Profile, Team and Tools. Show a step indicator, validate each form before moving on, save progress in localStorage, and end with a checklist of what was completed.'
  },
  {
    text: 'Networking App',
    prompt: 'Build a professional networking app with a profile page for experience and skills, a people you may know list with Connect buttons, a messages page with a conversation list and chat thread, and an activity feed of posts. Use mock data.'
  },
  {
    text: 'Room Visualizer',
    prompt: 'Build a room visualizer where users place furniture from a catalog into a 3D room with three.js. Items can be moved, rotated and recolored, the catalog can be filtered by category, and the layout is saved in localStorage.'
  }
];

export default function HomePage() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showGlobalSettings, setShowGlobalSettings] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectSummary | null>(null);
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; project: ProjectSummary | null }>({ isOpen: false, project: null });
  const [isDeleting, setIsDeleting] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [prompt, setPrompt] = useState('');
  const DEFAULT_ASSISTANT: ActiveCliId = DEFAULT_ACTIVE_CLI;
  const DEFAULT_MODEL = getDefaultModelForCli(DEFAULT_ASSISTANT);
  const sanitizeAssistant = useCallback(
    (cli?: string | null) => sanitizeActiveCli(cli, DEFAULT_ASSISTANT),
    [DEFAULT_ASSISTANT]
  );
  const normalizeModelForAssistant = useCallback(
    (assistant: string, model?: string | null) => normalizeModelForCli(assistant, model, DEFAULT_ASSISTANT),
    [DEFAULT_ASSISTANT]
  );

  const normalizeProjectPayload = useCallback((project: any): ProjectSummary => {
    const preferred = sanitizeAssistant(project?.preferredCli ?? project?.preferred_cli);
    const selected = normalizeModelForAssistant(preferred, project?.selectedModel ?? project?.selected_model);

    return {
      id: project.id,
      name: project.name,
      description: project.description ?? null,
      status: project.status,
      previewUrl: project.previewUrl ?? project.preview_url ?? null,
      createdAt: project.createdAt ?? project.created_at ?? new Date().toISOString(),
      updatedAt: project.updatedAt ?? project.updated_at,
      lastActiveAt: project.lastActiveAt ?? project.last_active_at ?? null,
      lastMessageAt: project.lastMessageAt ?? project.last_message_at ?? null,
      initialPrompt: project.initialPrompt ?? project.initial_prompt ?? null,
      services: project.services,
      preferredCli: preferred as ProjectSummary['preferredCli'],
      selectedModel: selected,
      fallbackEnabled: project.fallbackEnabled ?? project.fallback_enabled ?? false,
    };
  }, [sanitizeAssistant, normalizeModelForAssistant]);
  const [selectedAssistant, setSelectedAssistant] = useState<ActiveCliId>(DEFAULT_ASSISTANT);
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODEL);
  const {
    effort: reasoningEffort,
    levels: reasoningEffortLevels,
    setEffort: setReasoningEffort,
  } = useReasoningEffort(selectedAssistant, selectedModel);
  const [usingGlobalDefaults, setUsingGlobalDefaults] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [cliStatus, setCLIStatus] = useState<CLIStatus>({});
  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const selectedAssistantOption = ACTIVE_CLI_OPTIONS_MAP[selectedAssistant];

  // Restore the sidebar preference; small screens start collapsed
  useEffect(() => {
    const storedPreference = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (storedPreference !== null) {
      setSidebarOpen(storedPreference === 'true');
    } else if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, []);

  const toggleSidebar = (open: boolean) => {
    setSidebarOpen(open);
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(open));
  };
  
  // Get available models based on current assistant
  const availableModels = MODEL_OPTIONS_BY_ASSISTANT[selectedAssistant] || [];
  
  // Sync with Global Settings (until user overrides locally)
  const { settings: globalSettings } = useGlobalSettings();
  
  // Check if this is a fresh page load (not navigation)
  useEffect(() => {
    const isPageRefresh = !sessionStorage.getItem('navigationFlag');
    
    if (isPageRefresh) {
      // Fresh page load or refresh - use global defaults
      sessionStorage.setItem('navigationFlag', 'true');
      setIsInitialLoad(true);
      setUsingGlobalDefaults(true);
    } else {
      // Navigation within session - check for stored selections
      const storedAssistantRaw = sessionStorage.getItem('selectedAssistant');
      const storedModelRaw = sessionStorage.getItem('selectedModel');

      if (storedModelRaw) {
        const storedAssistant = sanitizeAssistant(storedAssistantRaw);
        const storedModel = normalizeModelForAssistant(storedAssistant, storedModelRaw);
        setSelectedAssistant(storedAssistant);
        setSelectedModel(storedModel);
        setUsingGlobalDefaults(false);
        setIsInitialLoad(false);
        return;
      }
    }
    
    // Clean up navigation flag on unmount
    return () => {
      // Don't clear on navigation, only on actual page unload
    };
  }, [sanitizeAssistant, normalizeModelForAssistant]);
  
  // Apply global settings when using defaults
  useEffect(() => {
    if (!usingGlobalDefaults || !isInitialLoad) return;
    
    const cli = sanitizeAssistant(globalSettings?.default_cli);
    setSelectedAssistant(cli);
    const modelFromGlobal = globalSettings?.cli_settings?.[cli]?.model;
    setSelectedModel(normalizeModelForAssistant(cli, modelFromGlobal));
  }, [globalSettings, usingGlobalDefaults, isInitialLoad, sanitizeAssistant, normalizeModelForAssistant]);
  
  // Save selections to sessionStorage when they change
  useEffect(() => {
    if (!isInitialLoad && selectedAssistant && selectedModel) {
      const normalizedAssistant = sanitizeAssistant(selectedAssistant);
      sessionStorage.setItem('selectedAssistant', normalizedAssistant);
      sessionStorage.setItem('selectedModel', normalizeModelForAssistant(normalizedAssistant, selectedModel));
    }
  }, [selectedAssistant, selectedModel, isInitialLoad, sanitizeAssistant, normalizeModelForAssistant]);
  
  // Clear navigation flag on page unload
  useEffect(() => {
    const handleBeforeUnload = () => {
      sessionStorage.removeItem('navigationFlag');
    };
    
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);
  const [showAssistantDropdown, setShowAssistantDropdown] = useState(false);
  const [showModelDropdown, setShowModelDropdown] = useState(false);
  const [showEffortDropdown, setShowEffortDropdown] = useState(false);
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [uploadedImages, setUploadedImages] = useState<{ id: string; name: string; url: string; path: string; file?: File }[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const router = useRouter();
  const prefetchTimers = useRef<Map<string, NodeJS.Timeout>>(new Map());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const assistantDropdownRef = useRef<HTMLDivElement>(null);
  const modelDropdownRef = useRef<HTMLDivElement>(null);
  const effortDropdownRef = useRef<HTMLDivElement>(null);

  // Grow the prompt box with its content up to the max height
  useEffect(() => {
    const textarea = promptRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 240)}px`;
  }, [prompt]);

  // Check CLI installation status
  useEffect(() => {
    const checkingStatus = ASSISTANT_OPTIONS.reduce<CLIStatus>((acc, cli) => {
      acc[cli.id] = {
        installed: false,
        checking: true,
        available: false,
        configured: false,
      };
      return acc;
    }, {});
    setCLIStatus(checkingStatus);

    fetchCliStatusSnapshot()
      .then((status) => setCLIStatus(status))
      .catch((error) => {
        console.error('Failed to check CLI status:', error);
        setCLIStatus(createCliStatusFallback());
      });
  }, []);

  // Click outside handler
  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      const target = event.target as Node;

      const assistantEl = assistantDropdownRef.current;
      if (assistantEl && !assistantEl.contains(target)) {
        setShowAssistantDropdown(false);
      }

      const modelEl = modelDropdownRef.current;
      if (modelEl && !modelEl.contains(target)) {
        setShowModelDropdown(false);
      }

      const effortEl = effortDropdownRef.current;
      if (effortEl && !effortEl.contains(target)) {
        setShowEffortDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleDocumentClick);
    return () => {
      document.removeEventListener('mousedown', handleDocumentClick);
    };
  }, []);

  // Format time for display
  const formatTime = (dateString: string | null) => {
    if (!dateString) return 'Never';
    
    // Server sends UTC time without 'Z' suffix, so we need to add it
    // to ensure it's parsed as UTC, not local time
    let utcDateString = dateString;
    
    // Check if the string has timezone info
    const hasTimezone = dateString.endsWith('Z') || 
                       dateString.includes('+') || 
                       dateString.match(/[-+]\d{2}:\d{2}$/);
    
    if (!hasTimezone) {
      // Add 'Z' to indicate UTC
      utcDateString = dateString + 'Z';
    }
    
    // Parse the date as UTC
    const date = new Date(utcDateString);
    const now = new Date();
    // Calculate the actual time difference
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 30) return `${diffDays}d ago`;
    
    return date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
    });
  };

  // Format CLI and model information
  const formatCliInfo = (cli?: string, model?: string) => {
    const normalizedCli = sanitizeAssistant(cli);
    const assistantOption = ACTIVE_CLI_OPTIONS_MAP[normalizedCli];
    const cliName = assistantOption?.name ?? 'Claude Code';
    const modelId = normalizeModelForAssistant(normalizedCli, model);
    const modelLabel = getModelDisplayName(normalizedCli, modelId);
    return `${cliName} • ${modelLabel}`;
  };

  const formatFullTime = (dateString: string) => {
    return new Date(dateString).toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const load = useCallback(async () => {
    try {
      const r = await fetchAPI(`${API_BASE}/api/projects`);
      if (!r.ok) {
        console.warn('Failed to load projects: HTTP', r.status);
        setProjects([]);
        return;
      }

      const payload = await r.json();
      if (payload?.success === false) {
        console.error('Failed to load projects:', payload?.error || payload?.message);
        setProjects([]);
        return;
      }

      const items: unknown[] = Array.isArray(payload?.data)
        ? payload.data
        : Array.isArray(payload)
        ? payload
        : [];

      const normalized: ProjectSummary[] = items
        .filter((project): project is Record<string, unknown> => Boolean(project && typeof project === 'object'))
        .map((project) => normalizeProjectPayload(project));

      const sortedProjects = normalized.sort((a, b) => {
        const aTime = a.lastMessageAt ?? a.createdAt;
        const bTime = b.lastMessageAt ?? b.createdAt;
        if (!aTime) return 1;
        if (!bTime) return -1;
        return new Date(bTime).getTime() - new Date(aTime).getTime();
      });

      setProjects(sortedProjects);
    } catch (error) {
      console.warn('Failed to load projects:', error);
      setProjects([]);
    } finally {
      setProjectsLoaded(true);
    }
  }, [normalizeProjectPayload]);
  
  async function onCreated() { await load(); }
  
  async function start(projectId: string) {
    try {
      await fetchAPI(`${API_BASE}/api/projects/${projectId}/preview/start`, { method: 'POST' });
      await load();
    } catch (error) {
      console.warn('Failed to start project:', error);
    }
  }
  
  async function stop(projectId: string) {
    try {
      await fetchAPI(`${API_BASE}/api/projects/${projectId}/preview/stop`, { method: 'POST' });
      await load();
    } catch (error) {
      console.warn('Failed to stop project:', error);
    }
  }

  const showToast = useCallback((message: string, type: 'success' | 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const openDeleteModal = (project: ProjectSummary) => {
    setDeleteModal({ isOpen: true, project });
  };

  const closeDeleteModal = () => {
    setDeleteModal({ isOpen: false, project: null });
  };

  async function deleteProject() {
    if (!deleteModal.project) return;
    
    setIsDeleting(true);
    try {
      const response = await fetchAPI(`${API_BASE}/api/projects/${deleteModal.project.id}`, { method: 'DELETE' });
      
      if (response.ok) {
        showToast('Project deleted successfully', 'success');
        await load();
        closeDeleteModal();
      } else {
        const errorData = await response.json().catch(() => ({ detail: 'Failed to delete project' }));
        showToast(errorData.detail || 'Failed to delete project', 'error');
      }
    } catch (error) {
      console.warn('Failed to delete project:', error);
      showToast('Failed to delete project. Please try again.', 'error');
    } finally {
      setIsDeleting(false);
    }
  }

  async function duplicateProject(project: ProjectSummary) {
    try {
      const response = await fetchAPI(`${API_BASE}/api/projects/${project.id}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `${project.name} (Copy)` }),
      });

      if (response.ok) {
        showToast(`Duplicated "${project.name}"`, 'success');
        await load();
      } else {
        const errorData = await response.json().catch(() => ({ error: 'Failed to duplicate project' }));
        showToast(errorData.error || 'Failed to duplicate project', 'error');
      }
    } catch (error) {
      console.warn('Failed to duplicate project:', error);
      showToast('Failed to duplicate project. Please try again.', 'error');
    }
  }

  async function updateProject(projectId: string, newName: string) {
    try {
      const response = await fetchAPI(`${API_BASE}/api/projects/${projectId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName })
      });
      
      if (response.ok) {
        showToast('Project updated successfully', 'success');
        await load();
        setEditingProject(null);
      } else {
        const errorData = await response.json().catch(() => ({ detail: 'Failed to update project' }));
        showToast(errorData.detail || 'Failed to update project', 'error');
      }
    } catch (error) {
      console.warn('Failed to update project:', error);
      showToast('Failed to update project. Please try again.', 'error');
    }
  }

  // Handle files (for both drag drop and file input)
  const handleFiles = useCallback(async (files: FileList | File[]) => {
    setIsUploading(true);
    
    try {
      const filesArray = Array.from(files as ArrayLike<File>);
      const imagesToAdd = filesArray
        .filter(file => file.type.startsWith('image/'))
        .map(file => ({
          id: crypto.randomUUID(),
          name: file.name,
          url: URL.createObjectURL(file),
          path: '',
          file,
        }));

      if (imagesToAdd.length > 0) {
        setUploadedImages(prev => [...prev, ...imagesToAdd]);
      }
    } catch (error) {
      console.error('Image processing failed:', error);
      showToast('Failed to process image. Please try again.', 'error');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, [showToast]);

  // Handle image upload - store locally first, upload after project creation
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    
    await handleFiles(files);
  };

  // Drag and drop handlers
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Only set to false if we're leaving the container completely
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragOver(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    const files = e.dataTransfer.files;
    if (files.length > 0) {
      handleFiles(files);
    }
  };

  // Remove uploaded image
  const removeImage = (id: string) => {
    setUploadedImages(prev => {
      const imageToRemove = prev.find(img => img.id === id);
      if (imageToRemove) {
        URL.revokeObjectURL(imageToRemove.url);
      }
      return prev.filter(img => img.id !== id);
    });
  };

  const handleSubmit = async () => {
    if ((!prompt.trim() && uploadedImages.length === 0) || isCreatingProject) return;
    
    setIsCreatingProject(true);
    
    // Generate a unique project ID
    const projectId = `project-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    try {
      // Create a new project first
      const response = await fetchAPI(`${API_BASE}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: projectId,
          name: prompt.slice(0, 50) + (prompt.length > 50 ? '...' : ''),
          initialPrompt: prompt.trim(),
          preferredCli: selectedAssistant,
          selectedModel
        })
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        console.error('Failed to create project:', errorData);
        showToast('Failed to create project', 'error');
        setIsCreatingProject(false);
        return;
      }
      
      const payload = await response.json();
      const projectData = (payload && typeof payload === 'object') ? (payload.data ?? payload) : payload;
      const createdProjectId: string | undefined = projectData?.id ?? projectId;
      if (!createdProjectId) {
        console.error('Create project response missing id:', payload);
        showToast('Failed to create project (invalid response)', 'error');
        setIsCreatingProject(false);
        return;
      }
      if (createdProjectId !== projectId) {
        console.warn('Project ID mismatch between request and response:', {
          requestedId: projectId,
          responseId: createdProjectId,
          payload
        });
      }
      
      // Upload images if any
      let imageData: any[] = [];
      
      if (uploadedImages.length > 0) {
        try {
          for (let i = 0; i < uploadedImages.length; i++) {
            const image = uploadedImages[i];
            if (!image.file) continue;
            
            const formData = new FormData();
            formData.append('file', image.file);

            const uploadResponse = await fetchAPI(`${API_BASE}/api/assets/${createdProjectId}/upload`, {
              method: 'POST',
              body: formData
            });

            if (uploadResponse.ok) {
              const result = await uploadResponse.json();
              // Track image data for API
              imageData.push({
                name: result.filename || image.name,
                path: result.absolute_path,
                public_url: typeof result.public_url === 'string' ? result.public_url : undefined
              });
            }
          }
        } catch (uploadError) {
          console.error('Image upload failed:', uploadError);
          showToast('Images could not be uploaded, but project was created', 'error');
        }
      }
      
      // Execute initial prompt directly with images
      if (prompt.trim()) {
        try {
          const actResponse = await fetchAPI(`${API_BASE}/api/chat/${createdProjectId}/act`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              instruction: prompt.trim(), // Original prompt without image paths
              images: imageData,
              isInitialPrompt: true,
              cliPreference: selectedAssistant,
              selectedModel,
              reasoningEffort
            })
          });
          
          if (actResponse.ok) {
            // Successfully kicked off ACT with image payloads
          } else {
            console.error('ACT failed:', await actResponse.text());
          }
        } catch (actError) {
          console.error('ACT API error:', actError);
        }
      }
      
      // Navigate to chat page with model and CLI parameters
      uploadedImages.forEach(image => {
        if (image.url) {
          URL.revokeObjectURL(image.url);
        }
      });
      setUploadedImages([]);
      setPrompt('');

      const params = new URLSearchParams();
      if (selectedAssistant) params.set('cli', selectedAssistant);
      if (selectedModel) params.set('model', selectedModel);
      router.push(`/${createdProjectId}/chat${params.toString() ? '?' + params.toString() : ''}`);
      
    } catch (error) {
      console.error('Failed to create project:', error);
      showToast('Failed to create project', 'error');
    } finally {
      setIsCreatingProject(false);
    }
  };

  useEffect(() => { 
    load();
    
    // Handle clipboard paste for images
    const handlePaste = (e: ClipboardEvent) => {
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
    const timers = prefetchTimers.current;

    // Cleanup prefetch timers
    return () => {
      timers.forEach(timer => clearTimeout(timer));
      timers.clear();
      document.removeEventListener('paste', handlePaste);
    };
  }, [selectedAssistant, handleFiles, load]);

  // Update models when assistant changes
  const handleAssistantChange = (assistant: string) => {
    // Don't allow selecting uninstalled CLIs
    if (!cliStatus[assistant]?.installed) return;

    const sanitized = sanitizeAssistant(assistant);
    setUsingGlobalDefaults(false);
    setIsInitialLoad(false);
    setSelectedAssistant(sanitized);
    setSelectedModel(getDefaultModelForCli(sanitized));

    setShowAssistantDropdown(false);
  };

  const handleModelChange = (modelId: string) => {
    setUsingGlobalDefaults(false);
    setIsInitialLoad(false);
    setSelectedModel(normalizeModelForAssistant(selectedAssistant, modelId));
    setShowModelDropdown(false);
  };


  return (
    <div className="flex h-screen overflow-hidden bg-gray-50 text-gray-900">
      {sidebarOpen ? (
        <>
          {/* Backdrop when the sidebar overlays the page on small screens */}
          <div
            className="fixed inset-0 z-30 bg-gray-900/20 lg:hidden"
            onClick={() => toggleSidebar(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-gray-200 bg-gray-50 lg:static lg:z-auto">
            <div className="flex h-14 items-center justify-between pl-4 pr-2">
              <div className="flex items-center gap-2">
                <Image src="/Claudable_Icon.png" alt="" width={24} height={24} className="h-6 w-6 rounded-md" />
                <span className="font-display text-[17px] font-extrabold tracking-tight text-gray-900">Claudable</span>
              </div>
              <button
                type="button"
                onClick={() => toggleSidebar(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-200/70 hover:text-gray-900"
                title="Collapse sidebar"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center justify-between px-4 pb-1.5 pt-3">
              <span className="text-xs font-medium text-gray-500">Projects</span>
              {projects.length > 0 && (
                <span className="text-xs tabular-nums text-gray-400">{projects.length}</span>
              )}
            </div>

            <nav className="custom-scrollbar flex-1 overflow-y-auto px-2 pb-2">
              {!projectsLoaded ? (
                <div aria-hidden="true" className="animate-delayed-fade-in space-y-1 px-2 pt-1">
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="flex items-center gap-2.5 py-2">
                      <div className="h-8 w-8 rounded-lg bg-gray-200/70" />
                      <div className="h-3 flex-1 rounded bg-gray-200/70" />
                    </div>
                  ))}
                </div>
              ) : projects.length === 0 ? (
                <p className="px-2 py-8 text-center text-sm text-gray-500">No projects yet</p>
              ) : (
                <ul className="space-y-0.5">
                  {projects.map((project) => {
                    const projectCli = sanitizeAssistant(project.preferredCli);
                    const projectIcon = ACTIVE_CLI_OPTIONS_MAP[projectCli]?.icon ?? '/claude.png';
                    const projectModel = getModelDisplayName(
                      projectCli,
                      normalizeModelForAssistant(projectCli, project.selectedModel)
                    );

                    if (editingProject?.id === project.id) {
                      return (
                        <li key={project.id}>
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const formData = new FormData(e.target as HTMLFormElement);
                              const newName = formData.get('name') as string;
                              if (newName.trim()) {
                                updateProject(project.id, newName.trim());
                              }
                            }}
                            className="rounded-lg bg-white p-2 shadow-sm ring-1 ring-gray-200"
                          >
                            <input
                              name="name"
                              defaultValue={project.name}
                              className="w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                              autoFocus
                              onFocus={(e) => e.currentTarget.select()}
                              onBlur={() => setEditingProject(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setEditingProject(null);
                                }
                              }}
                            />
                            <div className="mt-2 flex justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setEditingProject(null)}
                                className="rounded-md px-2 py-1 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                onMouseDown={(e) => e.preventDefault()}
                                className="rounded-md bg-gray-900 px-2 py-1 text-xs font-medium text-white transition-colors hover:bg-gray-700"
                              >
                                Save
                              </button>
                            </div>
                          </form>
                        </li>
                      );
                    }

                    return (
                      <li key={project.id} className="group relative">
                        <button
                          type="button"
                          // Open the project with its own agent and model, the composer selection only applies to new projects
                          onClick={() => router.push(`/${project.id}/chat`)}
                          title={`${project.name}\n${formatCliInfo(projectCli, project.selectedModel ?? undefined)}`}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-gray-200/60"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white">
                            <Image src={projectIcon} alt="" width={16} height={16} className="h-4 w-4 object-contain" />
                          </span>
                          <span className="min-w-0 flex-1 group-focus-within:pr-20 group-hover:pr-20">
                            <span className="block truncate text-[13px] font-medium text-gray-800">{project.name}</span>
                            <span className="block truncate text-xs text-gray-500">
                              {formatTime(project.lastMessageAt || project.createdAt)} · {projectModel}
                            </span>
                          </span>
                        </button>
                        <div className="absolute right-1.5 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 rounded-md bg-gray-100 p-0.5 shadow-sm ring-1 ring-gray-200 group-focus-within:flex group-hover:flex">
                          <button
                            type="button"
                            onClick={() => duplicateProject(project)}
                            className="flex h-6 w-6 items-center justify-center rounded text-gray-500 transition-colors hover:bg-white hover:text-gray-900"
                            title="Duplicate / Remix project"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProject(project)}
                            className="flex h-6 w-6 items-center justify-center rounded text-gray-500 transition-colors hover:bg-white hover:text-gray-900"
                            title="Edit project name"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteModal(project)}
                            className="flex h-6 w-6 items-center justify-center rounded text-gray-500 transition-colors hover:bg-white hover:text-red-600"
                            title="Delete project"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </nav>

            <div className="border-t border-gray-200 p-2">
              <button
                type="button"
                onClick={() => setShowGlobalSettings(true)}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-200/60 hover:text-gray-900"
              >
                <Settings className="h-4 w-4 text-gray-500" />
                Settings
              </button>
            </div>
          </aside>
        </>
      ) : (
        <aside className="flex w-[60px] shrink-0 flex-col items-center gap-1 border-r border-gray-200 bg-gray-50 py-3">
          <Image src="/Claudable_Icon.png" alt="Claudable" width={24} height={24} className="mb-2 h-6 w-6 rounded-md" />
          <button
            type="button"
            onClick={() => toggleSidebar(true)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-200/70 hover:text-gray-900"
            title="Open sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowGlobalSettings(true)}
            className="mt-auto flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-200/70 hover:text-gray-900"
            title="Settings"
          >
            <Settings className="h-4 w-4" />
          </button>
        </aside>
      )}

      {/* Main stage */}
      <main className="flex min-w-0 flex-1 flex-col p-2">
        <div className="relative flex flex-1 flex-col overflow-hidden rounded-2xl border border-gray-200/80 bg-white">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: HERO_GLOW }} />

          <div className="relative flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-12">
            <div className="w-full max-w-[720px]">
              <div className="mb-10 text-center">
                <h1
                  className="font-display select-none text-6xl font-extrabold text-brand-500 sm:text-[72px] sm:leading-[72px]"
                  style={{ letterSpacing: '-0.06em' }}
                >
                  Claudable
                </h1>
                <p className="mt-5 text-lg font-light tracking-tight text-gray-600 sm:text-xl">
                  Connect CLI Agent • Build what you want • Deploy instantly
                </p>
              </div>

              {/* Main Input Form */}
              <form
                onSubmit={(e) => { e.preventDefault(); handleSubmit(); }}
                onDragEnter={handleDragEnter}
                onDragLeave={handleDragLeave}
                onDragOver={handleDragOver}
                onDrop={handleDrop}
                className={`relative rounded-[24px] border bg-white shadow-composer transition-[border-color,box-shadow] duration-150 ${
                  isDragOver
                    ? 'border-brand-400 ring-4 ring-brand-500/15'
                    : 'border-gray-200 focus-within:border-gray-300'
                }`}
              >
                {uploadedImages.length > 0 && (
                  <div className="flex flex-wrap gap-2 px-4 pt-4">
                    {uploadedImages.map((image, index) => (
                      <div key={image.id} className="group relative">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={image.url}
                          alt={image.name}
                          className="h-16 w-16 rounded-xl border border-gray-200 object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removeImage(image.id)}
                          className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-gray-900 text-white opacity-0 shadow transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                          aria-label={`Remove image ${index + 1}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <textarea
                  ref={promptRef}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Ask Claudable to create a blog about..."
                  disabled={isCreatingProject}
                  rows={3}
                  className="block max-h-[240px] min-h-[96px] w-full resize-none bg-transparent px-5 pt-4 text-base leading-relaxed text-gray-900 placeholder:text-gray-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (e.metaKey || e.ctrlKey) {
                        e.preventDefault();
                        handleSubmit();
                      } else if (!e.shiftKey) {
                        e.preventDefault();
                        handleSubmit();
                      }
                    }
                  }}
                />

                <div className="flex items-center gap-1.5 px-3 pb-3 pt-2">
                  {/* Image Upload Button */}
                  <label
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-gray-200 text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-900"
                    title="Upload images"
                  >
                    <ImagePlus className="h-4 w-4" />
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleImageUpload}
                      disabled={isUploading || isCreatingProject}
                      className="hidden"
                    />
                  </label>

                  {/* Agent Selector */}
                  <div className="relative" ref={assistantDropdownRef}>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAssistantDropdown(!showAssistantDropdown);
                        setShowModelDropdown(false);
                      }}
                      aria-haspopup="menu"
                      aria-expanded={showAssistantDropdown}
                      className="flex h-8 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 hover:text-gray-900"
                    >
                      <Image
                        src={selectedAssistantOption?.icon ?? '/claude.png'}
                        alt=""
                        width={16}
                        height={16}
                        className="h-4 w-4 object-contain"
                      />
                      <span className="hidden md:inline">
                        {selectedAssistantOption?.name ?? 'Claude Code'}
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
                    </button>

                    {showAssistantDropdown && (
                      <div role="menu" className="absolute left-0 top-full z-50 mt-1.5 min-w-[220px] rounded-xl border border-gray-200 bg-white p-1 shadow-popover">
                        {ASSISTANT_OPTIONS.map((option) => {
                          const status = cliStatus[option.id];
                          const isSelected = selectedAssistant === option.id;
                          return (
                            <button
                              key={option.id}
                              type="button"
                              role="menuitem"
                              onClick={() => handleAssistantChange(option.id)}
                              disabled={!status?.installed}
                              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-gray-800 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                            >
                              <Image
                                src={option.icon ?? '/claude.png'}
                                alt=""
                                width={16}
                                height={16}
                                className="h-4 w-4 object-contain"
                              />
                              <span className="flex-1 font-medium">{option.name}</span>
                              {isSelected ? (
                                <Check className="h-4 w-4 text-gray-900" />
                              ) : status && !status.installed && !status.checking ? (
                                <span className="text-xs text-gray-400">Not installed</span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Model Selector */}
                  <div className="relative" ref={modelDropdownRef}>
                    <button
                      type="button"
                      onClick={() => {
                        setShowModelDropdown((current) => !current);
                        setShowAssistantDropdown(false);
                      }}
                      aria-haspopup="menu"
                      aria-expanded={showModelDropdown}
                      className="flex h-8 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 hover:text-gray-900"
                    >
                      <span className="whitespace-nowrap">
                        {availableModels.find(m => m.id === selectedModel)?.name ?? getModelDisplayName(selectedAssistant, selectedModel)}
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
                    </button>

                    {showModelDropdown && (
                      <div role="menu" className="absolute left-0 top-full z-50 mt-1.5 max-h-[300px] min-w-[220px] overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-popover">
                        {availableModels.map((model) => (
                          <button
                            key={model.id}
                            type="button"
                            role="menuitem"
                            onClick={() => handleModelChange(model.id)}
                            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-gray-800 transition-colors hover:bg-gray-100"
                          >
                            <span className="flex-1 whitespace-nowrap">{model.name}</span>
                            {selectedModel === model.id && <Check className="h-4 w-4 text-gray-900" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Reasoning Effort Selector */}
                  {reasoningEffortLevels.length > 0 && (
                    <div className="relative" ref={effortDropdownRef}>
                      <button
                        type="button"
                        onClick={() => setShowEffortDropdown((current) => !current)}
                        aria-haspopup="menu"
                        aria-expanded={showEffortDropdown}
                        aria-label={`Reasoning effort: ${getReasoningEffortLabel(reasoningEffort)}`}
                        title="Reasoning effort"
                        className="flex h-8 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 hover:text-gray-900"
                      >
                        <Brain className="h-4 w-4 text-gray-500" />
                        <span className="whitespace-nowrap">{getReasoningEffortLabel(reasoningEffort)}</span>
                        <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
                      </button>

                      {showEffortDropdown && (
                        <div role="menu" className="absolute left-0 top-full z-50 mt-1.5 min-w-[180px] rounded-xl border border-gray-200 bg-white p-1 shadow-popover">
                          {[undefined, ...reasoningEffortLevels].map((level) => (
                            <button
                              key={level ?? 'default'}
                              type="button"
                              role="menuitemradio"
                              aria-checked={level === reasoningEffort}
                              onClick={() => {
                                setReasoningEffort(level);
                                setShowEffortDropdown(false);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-gray-800 transition-colors hover:bg-gray-100"
                            >
                              <span className="flex-1 whitespace-nowrap">{getReasoningEffortLabel(level)}</span>
                              {level === reasoningEffort && <Check className="h-4 w-4 text-gray-900" />}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Send Button */}
                  <button
                    type="submit"
                    disabled={(!prompt.trim() && uploadedImages.length === 0) || isCreatingProject}
                    className="ml-auto flex h-8 w-8 items-center justify-center rounded-full bg-gray-900 text-white transition-colors hover:bg-gray-700 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
                    aria-label="Create project"
                  >
                    {isCreatingProject ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
                    )}
                  </button>
                </div>

                {/* Drag overlay */}
                {isDragOver && (
                  <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 rounded-[24px] border-2 border-dashed border-brand-400 bg-brand-50/90">
                    <ImagePlus className="h-6 w-6 text-brand-600" />
                    <p className="text-sm font-semibold text-brand-700">Drop images here</p>
                    <p className="text-xs text-brand-600">Supports: JPG, PNG, GIF, WEBP</p>
                  </div>
                )}
              </form>

              {/* Example prompts */}
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {EXAMPLE_PROMPTS.map((example) => (
                  <button
                    key={example.text}
                    type="button"
                    onClick={() => setPrompt(example.prompt)}
                    disabled={isCreatingProject}
                    className="rounded-full border border-gray-200 bg-white/70 px-3.5 py-1.5 text-sm text-gray-600 backdrop-blur-sm transition-colors hover:border-gray-300 hover:bg-white hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {example.text}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Global Settings Modal */}
      <GlobalSettings
        isOpen={showGlobalSettings}
        onClose={() => setShowGlobalSettings(false)}
      />

      {/* Delete Project Modal */}
      <AnimatePresence>
        {deleteModal.isOpen && deleteModal.project && (
          <motion.div
            key="delete-project"
            className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/30 p-4 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (!isDeleting) closeDeleteModal();
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-project-title"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.15 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-xl"
            >
              <div className="mb-4 flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50">
                  <Trash2 className="h-5 w-5 text-red-600" />
                </div>
                <div>
                  <h3 id="delete-project-title" className="text-base font-semibold text-gray-900">Delete Project</h3>
                  <p className="text-sm text-gray-500">This action cannot be undone</p>
                </div>
              </div>

              <p className="mb-6 text-sm leading-relaxed text-gray-700">
                Are you sure you want to delete <strong className="font-semibold text-gray-900">&quot;{deleteModal.project.name}&quot;</strong>?
                This will permanently delete all project files and chat history.
              </p>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeDeleteModal}
                  disabled={isDeleting}
                  className="rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={deleteProject}
                  disabled={isDeleting}
                  className="flex items-center gap-2 rounded-lg bg-red-600 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Deleting...
                    </>
                  ) : (
                    'Delete Project'
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Messages */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key="toast"
            className="fixed bottom-5 right-5 z-50"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.15 }}
          >
            <div role="status" className="flex max-w-sm items-center gap-2.5 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-popover">
              {toast.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              )}
              <p className="text-sm font-medium text-gray-800">{toast.message}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
