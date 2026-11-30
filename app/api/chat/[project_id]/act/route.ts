/**
 * AI Action API Route
 * POST /api/chat/[project_id]/act - Execute AI command
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  getProjectById,
  updateProject,
  updateProjectActivity,
} from '@/lib/services/project';
import { createMessage } from '@/lib/services/message';
import { initializeNextJsProject as initializeClaudeProject, applyChanges as applyClaudeChanges } from '@/lib/services/cli/claude';
import { initializeNextJsProject as initializeCodexProject, applyChanges as applyCodexChanges } from '@/lib/services/cli/codex';
import { initializeNextJsProject as initializeGeminiProject, applyChanges as applyGeminiChanges } from '@/lib/services/cli/gemini';
import { initializeNextJsProject as initializeOpenCodeProject, applyChanges as applyOpenCodeChanges } from '@/lib/services/cli/opencode';
import { getCliSessionId } from '@/lib/services/chat-sessions';
import {
  getDefaultModelForCli,
  getModelDisplayName,
  getReasoningEffortsForModel,
  normalizeModelId,
} from '@/lib/constants/cliModels';
import { isActiveCliId, sanitizeActiveCli } from '@/lib/utils/cliOptions';
import { streamManager } from '@/lib/services/stream';
import type { ChatActRequest } from '@/types/backend';
import { generateProjectId } from '@/lib/utils';
import { previewManager } from '@/lib/services/preview';
import path from 'path';
import fs from 'fs/promises';
import { randomUUID } from 'crypto';
import { serializeMessage } from '@/lib/serializers/chat';
import {
  upsertUserRequest,
  markUserRequestAsProcessing,
} from '@/lib/services/user-requests';
import { getProjectKnowledge } from '@/lib/services/project-knowledge';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

function coerceString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

const PROJECTS_DIR = process.env.PROJECTS_DIR || './data/projects';
const PROJECTS_DIR_ABSOLUTE = path.isAbsolute(PROJECTS_DIR)
  ? PROJECTS_DIR
  : path.resolve(process.cwd(), PROJECTS_DIR);

function resolveAssetsPath(projectId: string): string {
  return path.join(PROJECTS_DIR_ABSOLUTE, projectId, 'assets');
}

function ensureAbsoluteAssetPath(projectId: string, inputPath: string): string | null {
  if (!inputPath || inputPath.includes('\0')) {
    return null;
  }
  const projectBase = path.resolve(PROJECTS_DIR_ABSOLUTE, projectId);
  const projectBasePrefix = projectBase + path.sep;
  const normalized = path.normalize(inputPath);
  const candidate = path.isAbsolute(normalized)
    ? path.resolve(normalized)
    : (() => {
        const fromCwd = path.resolve(process.cwd(), normalized);
        if (fromCwd.startsWith(projectBasePrefix)) {
          return fromCwd;
        }
        return path.resolve(projectBase, normalized);
      })();

  if (!candidate.startsWith(projectBasePrefix)) {
    return null;
  }
  return candidate;
}

function resolveProjectRoot(projectId: string, repoPath?: string | null): string {
  if (repoPath) {
    return path.isAbsolute(repoPath) ? repoPath : path.resolve(process.cwd(), repoPath);
  }
  return path.join(PROJECTS_DIR_ABSOLUTE, projectId);
}

async function mirrorAssetToPublic(
  projectRoot: string,
  filename: string,
  sourcePath: string,
): Promise<{ publicPath: string | null; publicUrl: string | null }> {
  const resolvedSourcePath = path.isAbsolute(sourcePath) ? sourcePath : path.resolve(process.cwd(), sourcePath);
  const hostUploadsDir = path.join(process.cwd(), 'public', 'uploads');
  let hostPublicPath: string | null = null;

  try {
    await fs.mkdir(hostUploadsDir, { recursive: true });
    const destinationPath = path.join(hostUploadsDir, filename);
    try {
      await fs.access(destinationPath);
    } catch {
      await fs.copyFile(resolvedSourcePath, destinationPath);
    }
    hostPublicPath = destinationPath;
  } catch (error) {
    console.warn('[API] Failed to mirror asset into application public/uploads:', error);
  }

  try {
    const uploadsDir = path.join(projectRoot, 'public', 'uploads');
    await fs.mkdir(uploadsDir, { recursive: true });
    const destinationPath = path.join(uploadsDir, filename);
    try {
      await fs.access(destinationPath);
    } catch {
      await fs.copyFile(resolvedSourcePath, destinationPath);
    }
    return {
      publicPath: hostPublicPath ?? destinationPath,
      publicUrl: hostPublicPath ? `/uploads/${filename}` : null,
    };
  } catch (error) {
    console.warn('[API] Failed to mirror asset into project public/uploads:', error);
    if (hostPublicPath) {
      return { publicPath: hostPublicPath, publicUrl: `/uploads/${filename}` };
    }
    return { publicPath: null, publicUrl: null };
  }
}

function inferExtensionFromMime(mime?: string): string {
  if (!mime) return '.png';
  const normalized = mime.toLowerCase();
  if (normalized.includes('png')) return '.png';
  if (normalized.includes('jpeg') || normalized.includes('jpg')) return '.jpg';
  if (normalized.includes('gif')) return '.gif';
  if (normalized.includes('webp')) return '.webp';
  if (normalized.includes('svg')) return '.svg';
  return '.png';
}

async function materializeBase64Image(
  projectId: string,
  projectRoot: string,
  base64: string,
  nameHint?: string,
  mimeType?: string,
): Promise<{ absolutePath: string; filename: string; publicUrl: string | null }> {
  const buffer = Buffer.from(base64, 'base64');
  const extension = inferExtensionFromMime(mimeType);
  const safeName = nameHint && nameHint.trim() ? nameHint.trim() : `image-${randomUUID()}`;
  const filename = `${safeName.replace(/[^a-zA-Z0-9-_]/g, '-') || 'image'}-${randomUUID()}${extension}`;
  const assetsDir = resolveAssetsPath(projectId);
  await fs.mkdir(assetsDir, { recursive: true });
  const absolutePath = path.join(assetsDir, filename);
  await fs.writeFile(absolutePath, buffer);
  const mirror = await mirrorAssetToPublic(projectRoot, filename, absolutePath);
  return {
    absolutePath,
    filename,
    publicUrl: mirror.publicUrl,
  };
}

type RawImageAttachment = Record<string, unknown>;

async function normalizeImageAttachment(
  projectId: string,
  projectRoot: string,
  raw: RawImageAttachment,
  index: number,
): Promise<{ name: string; path: string; url: string; publicUrl?: string } | null> {
  const name = typeof raw.name === 'string' && raw.name.trim().length > 0 ? raw.name.trim() : `Image ${index + 1}`;
  const providedUrl = typeof raw.url === 'string' && raw.url.trim().length > 0 ? raw.url.trim() : undefined;
  const providedPublicUrl =
    typeof raw.public_url === 'string' && raw.public_url.trim().length > 0
      ? raw.public_url.trim()
      : typeof raw.publicUrl === 'string' && raw.publicUrl.trim().length > 0
      ? raw.publicUrl.trim()
      : undefined;

  const pathValue =
    typeof raw.path === 'string' && raw.path.trim().length > 0 ? ensureAbsoluteAssetPath(projectId, raw.path.trim()) : null;

  const base64DataCandidate =
    typeof raw.base64_data === 'string'
      ? raw.base64_data
      : typeof raw.base64Data === 'string'
      ? raw.base64Data
      : null;

  const mimeTypeCandidate =
    typeof raw.mime_type === 'string'
      ? raw.mime_type
      : typeof raw.mimeType === 'string'
      ? raw.mimeType
      : undefined;

  if (pathValue) {
    try {
      await fs.stat(pathValue);
      const filename = path.basename(pathValue);
      let effectivePublicUrl = providedPublicUrl;
      if (!effectivePublicUrl) {
        const mirror = await mirrorAssetToPublic(projectRoot, filename, pathValue);
        effectivePublicUrl = mirror.publicUrl ?? undefined;
      }
      return {
        name,
        path: pathValue,
        url: providedUrl ?? `/api/assets/${projectId}/${filename}`,
        publicUrl: effectivePublicUrl,
      };
    } catch {
      // fall through and try to materialize if base64 present
    }
  }

  if (base64DataCandidate) {
    try {
      const materialized = await materializeBase64Image(
        projectId,
        projectRoot,
        base64DataCandidate,
        name,
        mimeTypeCandidate,
      );
      return {
        name,
        path: materialized.absolutePath,
        url: providedUrl ?? `/api/assets/${projectId}/${materialized.filename}`,
        publicUrl: providedPublicUrl ?? materialized.publicUrl ?? undefined,
      };
    } catch (error) {
      console.error('[API] Failed to materialize base64 image:', error);
      return null;
    }
  }

  return null;
}

/**
 * POST /api/chat/[project_id]/act
 * Execute AI command
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const rawBody = await request.json().catch(() => ({}));
    const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as ChatActRequest &
      Record<string, unknown>;

    const project = await getProjectById(project_id);
    if (!project) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 },
      );
    }

    const legacyBody = body as Record<string, unknown>;
    const projectRoot = resolveProjectRoot(project_id, project.repoPath);
    const rawInstruction = typeof body.instruction === 'string' ? body.instruction : '';
    const instructionWithoutLegacyPaths = rawInstruction.replace(/\n*Image #\d+ path: [^\n]+/g, '').trim();

    const rawImages: RawImageAttachment[] = Array.isArray((body as Record<string, unknown>).images)
      ? ((body as Record<string, unknown>).images as RawImageAttachment[])
      : Array.isArray(legacyBody['images'])
      ? (legacyBody['images'] as RawImageAttachment[])
      : [];

    const processedImages: { name: string; path: string; url: string; publicUrl?: string }[] = [];
    for (let index = 0; index < rawImages.length; index += 1) {
      const normalized = await normalizeImageAttachment(project_id, projectRoot, rawImages[index], index);
      if (normalized) {
        processedImages.push(normalized);
      }
    }

    const imageLines = processedImages.map((image, idx) => {
      const publicNote = image.publicUrl ? ` (also copied to public${image.publicUrl} for use in <img>)` : '';
      return `Image #${idx + 1} path: ${image.path}${publicNote}`;
    });
    const imageHint =
      processedImages.length > 0
        ? 'Attached image file(s) are saved locally. Use the Read tool on the image path(s) below to inspect them visually.'
        : '';
    const finalInstruction = [instructionWithoutLegacyPaths, imageHint, imageLines.join('\n')]
      .filter((segment) => segment && segment.trim().length > 0)
      .join('\n\n')
      .trim();

    if (!finalInstruction) {
      return NextResponse.json(
        { success: false, error: 'instruction or images are required' },
        { status: 400 },
      );
    }

    const thinkingMode =
      body.thinkingMode === true ||
      legacyBody['thinking_mode'] === true ||
      legacyBody['thinking_mode'] === 'true';

    const requestedCli =
      coerceString((body as Record<string, unknown>).cliPreference) ??
      coerceString(legacyBody['cli_preference']);
    if (requestedCli && !isActiveCliId(requestedCli.toLowerCase())) {
      return NextResponse.json(
        { success: false, error: `Unsupported agent: ${requestedCli}` },
        { status: 400 },
      );
    }
    // Projects saved with a removed agent run on the default agent
    const cliPreference = sanitizeActiveCli(requestedCli ?? project.preferredCli);

    const selectedModelRaw =
      coerceString(body.selectedModel) ??
      coerceString(legacyBody['selected_model']) ??
      project.selectedModel ??
      getDefaultModelForCli(cliPreference);
    const selectedModel = normalizeModelId(cliPreference, selectedModelRaw);

    // Earlier clients asked Claude for high effort through an Extended thinking toggle
    const requestedEffort =
      coerceString(body.reasoningEffort)?.toLowerCase() ??
      coerceString(legacyBody['reasoning_effort'])?.toLowerCase() ??
      (thinkingMode && cliPreference === 'claude' ? 'high' : undefined);
    const reasoningEffort = getReasoningEffortsForModel(cliPreference, selectedModel).find(
      (level) => level === requestedEffort,
    );
    if (requestedEffort && !reasoningEffort) {
      return NextResponse.json(
        {
          success: false,
          error: `${getModelDisplayName(cliPreference, selectedModel)} does not offer the "${requestedEffort}" reasoning effort`,
        },
        { status: 400 },
      );
    }

    const conversationId =
      coerceString(body.conversationId) ?? coerceString(legacyBody['conversation_id']);

    const requestId =
      coerceString(body.requestId) ??
      coerceString(legacyBody['request_id']) ??
      generateProjectId();

    const isInitialPrompt =
      body.isInitialPrompt === true ||
      legacyBody['is_initial_prompt'] === true ||
      legacyBody['is_initial_prompt'] === 'true';

    const metadata =
      processedImages.length > 0
        ? {
            attachments: processedImages.map((image) => ({
              name: image.name,
              url: image.url,
              publicUrl: image.publicUrl,
              path: image.path,
            })),
          }
        : undefined;

    const userMessage = await createMessage({
      projectId: project_id,
      role: 'user',
      messageType: 'chat',
      content: finalInstruction,
      conversationId: conversationId ?? undefined,
      cliSource: cliPreference,
      metadata,
      requestId: requestId,
    });

    streamManager.publish(project_id, {
      type: 'message',
      data: serializeMessage(userMessage, { requestId }),
    });

    const projectPath = project.repoPath || path.join(PROJECTS_DIR_ABSOLUTE, project_id);
    const existingSelected = normalizeModelId(project.preferredCli ?? 'claude', project.selectedModel ?? undefined);
    const needsPreferenceUpdate =
      project.preferredCli !== cliPreference || existingSelected !== selectedModel;

    const storedInstruction =
      rawInstruction && rawInstruction.trim().length > 0
        ? rawInstruction.trim()
        : instructionWithoutLegacyPaths || finalInstruction;

    await Promise.all([
      requestId
        ? (async () => {
            try {
              await upsertUserRequest({
                id: requestId,
                projectId: project_id,
                instruction: storedInstruction || finalInstruction,
                cliPreference,
              });
              await markUserRequestAsProcessing(requestId);
            } catch (error) {
              console.error('[API] Failed to record user request metadata:', error);
            }
          })()
        : Promise.resolve(),
      updateProjectActivity(project_id).catch((error) => {
        console.warn('[API] Failed to update project activity:', error);
      }),
      needsPreferenceUpdate
        ? updateProject(project_id, {
            preferredCli: cliPreference,
            selectedModel,
          }).catch((error) => {
            console.error('[API] Failed to persist project CLI/model settings:', error);
          })
        : Promise.resolve(),
    ]);

    try {
      const status = previewManager.getStatus(project_id);
      if (!status.url) {
        previewManager.start(project_id).catch((error) => {
          console.warn('[API] Failed to auto-start preview (will continue):', error);
        });
      }
    } catch (error) {
      console.warn('[API] Preview auto-start check failed (will continue):', error);
    }

    let agentInstruction = finalInstruction;
    try {
      const knowledge = await getProjectKnowledge(project_id);
      if (knowledge.combinedPromptContext) {
        agentInstruction = `${knowledge.combinedPromptContext}\n\n${finalInstruction}`;
      }
    } catch (error) {
      console.warn('[API] Failed to load project knowledge (continuing without it):', error);
    }

    if (isInitialPrompt) {
      if (cliPreference === 'claude') {
        initializeClaudeProject(
          project_id,
          projectPath,
          agentInstruction,
          selectedModel,
          requestId,
          { reasoningEffort, checkpointSummary: storedInstruction },
        ).catch((error) => {
          console.error('[API] Failed to initialize project:', error);
        });
      } else {
        const executor =
          cliPreference === 'codex'
            ? initializeCodexProject
            : cliPreference === 'gemini'
            ? initializeGeminiProject
            : initializeOpenCodeProject;

        executor(
          project_id,
          projectPath,
          agentInstruction,
          selectedModel,
          requestId,
          reasoningEffort,
        ).catch((error) => {
          console.error('[API] Failed to initialize project:', error);
        });
      }
    } else {
      const sessionId =
        cliPreference === 'claude'
          ? project.activeClaudeSessionId || undefined
          : cliPreference === 'gemini' || cliPreference === 'opencode'
          ? (await getCliSessionId(project_id, cliPreference, selectedModel)) ?? undefined
          : undefined;

      if (cliPreference === 'claude') {
        applyClaudeChanges(
          project_id,
          projectPath,
          agentInstruction,
          selectedModel,
          sessionId,
          requestId,
          { reasoningEffort, checkpointSummary: storedInstruction },
        ).catch((error) => {
          console.error('[API] Failed to execute AI:', error);
        });
      } else {
        const executor =
          cliPreference === 'codex'
            ? applyCodexChanges
            : cliPreference === 'gemini'
            ? applyGeminiChanges
            : applyOpenCodeChanges;

        executor(
          project_id,
          projectPath,
          agentInstruction,
          selectedModel,
          sessionId,
          requestId,
          reasoningEffort,
        ).catch((error) => {
          console.error('[API] Failed to execute AI:', error);
        });
      }
    }

    return NextResponse.json({
      success: true,
      message: 'AI execution started',
      requestId,
      userMessageId: userMessage.id,
      conversationId: conversationId ?? null,
    });
  } catch (error) {
    console.error('[API] Failed to execute AI:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to execute AI',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 },
    );
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
