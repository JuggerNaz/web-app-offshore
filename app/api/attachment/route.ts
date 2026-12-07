import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient, isServiceRoleConfigured } from "@/utils/supabase/server";
import { getPaginationParams, createPaginationMeta, applyPagination, getSearchParam, buildSearchFilter } from "@/utils/pagination";
import { apiPaginated } from "@/utils/api-response";
import { handleSupabaseError } from "@/utils/api-error-handler";
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { getStorageHandler } from "@/utils/storage-factory";
import { withTenant } from "@/utils/tenant-auth";
import { parseMediaId } from "@/utils/attachment-category";

const execFileAsync = promisify(execFile);

const MEDIA_BUCKET = "inspection-media";

/** Convert a stored file path / public URL into a path relative to the media bucket. */
function toMediaBucketPath(p: string): string {
  if (!p) return p;
  const marker = `/${MEDIA_BUCKET}/`;
  const idx = p.indexOf(marker);
  if (p.startsWith("http") && idx !== -1) return p.slice(idx + marker.length).split("?")[0];
  return p;
}

/**
 * Load an `insp_media` row (photo/video captured in the inspection workspace) and make sure it
 * belongs to the caller's company (via its parent inspection record).
 */
async function loadAuthorizedMedia(mediaId: number, companyId: any) {
  const admin = (isServiceRoleConfigured() ? createAdminClient() : createClient()) as any;
  const { data: media } = await admin.from("insp_media").select("*").eq("media_id", mediaId).maybeSingle();
  if (!media) return { admin, media: null };

  if (companyId && media.inspection_id) {
    const { data: rec } = await admin
      .from("insp_records")
      .select("company_id")
      .eq("insp_id", media.inspection_id)
      .maybeSingle();
    if (rec?.company_id && String(rec.company_id) !== String(companyId)) return { admin, media: null };
  }
  return { admin, media };
}

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const GET = withTenant(async (request, { companyId }) => {
  const supabase = createClient();
  const paginationParams = getPaginationParams(request);

  // Optional ?q= search over the attachment's own text fields: the row name,
  // and the title / description / original file name stored inside `meta`.
  const q = getSearchParam(request);
  const searchColumns = [
    "name",
    "meta->>title",
    "meta->>description",
    "meta->>original_file_name",
  ];

  const buildAttachmentQuery = (columns: string[]) => {
    let attachmentQuery: any = (supabase as any)
      .from("attachment")
      .select("*", { count: "exact" })
      .eq("company_id", companyId);

    const searchFilter = buildSearchFilter(q, columns);
    if (searchFilter) {
      attachmentQuery = attachmentQuery.or(searchFilter);
    }

    return applyPagination(attachmentQuery, paginationParams);
  };

  let query = buildAttachmentQuery(searchColumns);
  let { data, error, count } = await query;

  if (error && searchColumns.length > 1) {
    // PostgREST can reject arrow-notation json filters inside or(); retry with
    // a plain name-only ilike so search still works.
    query = buildAttachmentQuery(["name"]);
    ({ data, error, count } = await query);
  }

  if (error) {
    return handleSupabaseError(error, "Failed to fetch attachments");
  }

  const enrichedData = await Promise.all(
    (data || []).map(async (attachment: any) => {
      const enrichment: any = {
        source_name: "Unknown",
        structure_name: null,
        structure_id: null,
        structure_type: null,
        component_name: null,
        component_id: null,
        inspection_name: null,
        inspection_id: null,
      };

      if (attachment.source_id) {
        if (attachment.source_type === "platform") {
          const { data: platform } = await (supabase as any)
            .from("platform")
            .select("title, plat_id")
            .eq("plat_id", attachment.source_id)
            .eq("company_id", companyId)
            .single();
          if (platform) {
            enrichment.source_name = platform.title;
            enrichment.structure_name = platform.title;
            enrichment.structure_id = platform.plat_id;
            enrichment.structure_type = "Platform";
          }
        }
        else if (attachment.source_type === "pipeline") {
          const { data: pipeline } = await (supabase as any)
            .from("u_pipeline")
            .select("title, pipe_id")
            .eq("pipe_id", attachment.source_id)
            .eq("company_id", companyId)
            .single();
          if (pipeline) {
            enrichment.source_name = pipeline.title;
            enrichment.structure_name = pipeline.title;
            enrichment.structure_id = pipeline.pipe_id;
            enrichment.structure_type = "Pipeline";
          }
        }
        else if (attachment.source_type === "component" || attachment.source_type === "structure_component") {
          const { data: component } = await supabase
            .from("structure_components")
            .select("q_id, id, structure_id")
            .eq("id", attachment.source_id)
            .single();

          if (component) {
            const compName = component.q_id || "Component";
            enrichment.source_name = compName;
            enrichment.component_name = compName;
            enrichment.component_id = component.id;

            if (component.structure_id) {
              const { data: platform } = await (supabase as any)
                .from("platform")
                .select("title, plat_id")
                .eq("plat_id", component.structure_id)
                .eq("company_id", companyId)
                .single();
              if (platform) {
                enrichment.structure_name = platform.title;
                enrichment.structure_id = platform.plat_id;
                enrichment.structure_type = "Platform";
              }
            }
          }
        }
        else if (attachment.source_type?.toLowerCase() === "inspection") {
          const { data: inspRecord } = await (supabase as any)
            .from("insp_records")
            .select("insp_id, jobpack_id, structure_id, component_id")
            .eq("insp_id", attachment.source_id)
            .eq("company_id", companyId)
            .single();

          if (inspRecord) {
            let jpName: any = null;
            let platName: any = null;
            
            if (inspRecord.jobpack_id) {
              const { data: jp } = await (supabase as any).from("jobpack").select("name").eq("id", inspRecord.jobpack_id).eq("company_id", companyId).single();
              if (jp) jpName = jp.name;
            }
            if (inspRecord.structure_id) {
              const { data: plat } = await (supabase as any).from("platform").select("title").eq("plat_id", inspRecord.structure_id).eq("company_id", companyId).single();
              if (plat) {
                platName = plat.title;
                enrichment.structure_name = plat.title;
                enrichment.structure_id = inspRecord.structure_id;
                enrichment.structure_type = "Platform";
              }
            }
            if (inspRecord.component_id) {
              enrichment.component_id = inspRecord.component_id;
              const { data: comp } = await supabase.from("structure_components").select("q_id").eq("id", inspRecord.component_id).single();
              if (comp) {
                enrichment.component_name = comp.q_id;
              }
            }
            
            let sourceStr = "Inspection";
            if (jpName && platName) sourceStr = `${jpName} | ${platName}`;
            else if (jpName) sourceStr = `JP: ${jpName}`;
            else if (platName) sourceStr = `Plat: ${platName}`;

            enrichment.source_name = sourceStr;
            enrichment.inspection_id = inspRecord.insp_id;
          }
        }
        else if (attachment.source_type === "inspection_planning") {
          const { data: inspection } = await (supabase as any)
            .from("inspection_planning")
            .select("name, id, metadata")
            .eq("id", attachment.source_id)
            .eq("company_id", companyId)
            .single();

          if (inspection) {
            enrichment.source_name = inspection.name;
            enrichment.inspection_name = inspection.name;
            enrichment.inspection_id = inspection.id;

            const metadata = inspection.metadata as any;
            if (metadata) {
              if (metadata.componentId) {
                const { data: component } = await supabase
                  .from("components")
                  .select("name, id, plat")
                  .eq("id", metadata.componentId)
                  .single();

                if (component) {
                  enrichment.component_name = component.name;
                  enrichment.component_id = component.id;

                  if (component.plat) {
                    const { data: platform } = await (supabase as any)
                      .from("platform")
                      .select("title, plat_id")
                      .eq("plat_id", component.plat)
                      .eq("company_id", companyId)
                      .single();
                    if (platform) {
                      enrichment.structure_name = platform.title;
                      enrichment.structure_id = platform.plat_id;
                      enrichment.structure_type = "Platform";
                    }
                  }
                }
              }
              else if (metadata.structureId) {
                const { data: platform } = await (supabase as any)
                  .from("platform")
                  .select("title, plat_id")
                  .eq("plat_id", metadata.structureId)
                  .eq("company_id", companyId)
                  .single();
                if (platform) {
                  enrichment.structure_name = platform.title;
                  enrichment.structure_id = platform.plat_id;
                  enrichment.structure_type = "Platform";
                }
              }
            }
          }
        }
        else if (attachment.source_type === "jobpack") {
          const { data: jobpack } = await (supabase as any)
            .from("jobpack")
            .select("name, id, metadata")
            .eq("id", attachment.source_id)
            .eq("company_id", companyId)
            .single();
          if (jobpack) {
            enrichment.source_name = jobpack.name;
            enrichment.structure_type = "Work Pack";

            const metadata = jobpack.metadata as any;
            if (metadata?.structures && Array.isArray(metadata.structures) && metadata.structures.length > 0) {
              const firstStr = metadata.structures[0];
              enrichment.structure_name = firstStr.title || firstStr.code || firstStr.name || "Multiple Structures";
              enrichment.structure_id = firstStr.id;
            }
          }
        }
        else if (attachment.source_type === "workpl" || attachment.source_type === "work_program") {
          const { data: workpl } = await supabase
            .from("workpl")
            .select("jobname, inspno, plantype")
            .eq("inspno", String(attachment.source_id))
            .single();
          if (workpl) {
            enrichment.source_name = workpl.jobname || workpl.inspno;
            enrichment.structure_type = workpl.plantype || "Work Program";
          }
        }
      }
      return { ...attachment, ...enrichment };
    })
  );

  const pagination = createPaginationMeta(paginationParams, count || 0);

  return apiPaginated(enrichedData, pagination);
});

export const POST = withTenant(async (request, { companyId }) => {
  const supabase = createClient();
  
  try {
    const formData = await (request as any).formData();

    const name = formData.get("name") as string;
    const source_type = formData.get("source_type") as string;
    const source_id_str = formData.get("source_id") as string;
    const title = (formData.get("title") as string) || "";
    const description = (formData.get("description") as string) || "";
    const sort_order = formData.get("sort_order") as string;

    const file = formData.get("file") as File;

    console.log(`[POST /api/attachment] Uploading file: ${file?.name}, size: ${file?.size}, type: ${file?.type}`);
    console.log(`[POST /api/attachment] Source Type: ${source_type}, Source ID: ${source_id_str}`);

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const source_id = Number(source_id_str);
    if (isNaN(source_id)) {
      console.error(`[POST /api/attachment] Invalid source_id: ${source_id_str}`);
      return NextResponse.json({ error: `Invalid source_id: ${source_id_str}` }, { status: 400 });
    }

    const originalFileExt = file.name.includes(".") ? file.name.split(".").pop() : "bin";
    const incompatibleFormats = ["wmv", "mkv", "avi", "asf", "flv"];
    const needsTranscoding = incompatibleFormats.includes(originalFileExt?.toLowerCase() || "");

    let fileToUpload: Buffer | File = file;
    let finalFileExt = originalFileExt;
    let finalContentType = file.type;
    let tempInputPath = "";
    let tempOutputPath = "";

    try {
      if (needsTranscoding) {
        console.log(`[POST /api/attachment] Incompatible format detected (${originalFileExt}). Starting transcoding...`);
        try {
          const tempDir = os.tmpdir();
          const safeExt = (originalFileExt || "wmv").replace(/[^a-zA-Z0-9]/g, "");
          tempInputPath = path.join(tempDir, `input-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${safeExt}`);
          tempOutputPath = path.join(tempDir, `output-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.mp4`);

          const buffer = Buffer.from(await file.arrayBuffer());
          await fs.writeFile(tempInputPath, buffer);

          console.log(`[POST /api/attachment] Running FFmpeg: ${tempInputPath} -> ${tempOutputPath}`);
          const { stdout, stderr } = await execFileAsync("ffmpeg", [
            "-i", tempInputPath,
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "23",
            "-c:a", "aac",
            "-b:a", "128k",
            "-y", tempOutputPath
          ]);
          
          if (stderr && stderr.includes('Error')) {
              console.warn("[POST /api/attachment] FFmpeg warning/error in stderr:", stderr);
          }

          fileToUpload = await fs.readFile(tempOutputPath);
          finalFileExt = "mp4";
          finalContentType = "video/mp4";
          console.log(`[POST /api/attachment] Transcoding complete. New size: ${fileToUpload instanceof File ? fileToUpload.size : fileToUpload.length}`);
        } catch (transcodeErr: any) {
          console.error("[POST /api/attachment] Transcoding failed critical error:", transcodeErr);
          if (transcodeErr.stderr) {
              console.error("[POST /api/attachment] FFmpeg Stderr:", transcodeErr.stderr);
          }
          fileToUpload = file;
        }
      }

      const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${finalFileExt}`;
      
      const settingsClient = isServiceRoleConfigured() ? createAdminClient() : supabase;
      const { data: settings, error: settingsError } = await settingsClient
        .from("company_settings" as any)
        .select("storage_provider, storage_config")
        .eq("company_id", companyId)
        .single() as any;

      if (settingsError || !settings) {
        console.error("[POST /api/attachment] Failed to load company settings:", settingsError);
        return NextResponse.json({ error: "Failed to resolve storage provider configuration. Please check your Preferences." }, { status: 500 });
      }

      console.log(`[POST /api/attachment] DB Settings Provider: "${settings.storage_provider}"`);
      console.log(`[POST /api/attachment] DB Settings Config Keys:`, Object.keys(settings.storage_config || {}));

      const handler = await getStorageHandler(settings.storage_provider, settings.storage_config);
      
      console.log(`[POST /api/attachment] Resolved Handler Class: ${handler.constructor.name}`);

      console.log(`[POST /api/attachment] Starting upload to ${settings.storage_provider}... (Size: ${fileToUpload instanceof File ? fileToUpload.size : fileToUpload.length} bytes, Type: ${finalContentType})`);
      const { publicUrl, filePath: storageFilePath } = await handler.upload(fileToUpload, fileName, finalContentType);
      console.log(`[POST /api/attachment] Upload successful! Provider: ${settings.storage_provider}`);
      console.log(`[POST /api/attachment] Generated Path: ${storageFilePath}`);
      console.log(`[POST /api/attachment] Generated Public URL: ${publicUrl}`);

      const { data, error } = await (supabase as any)
        .from("attachment")
        .insert([
          {
            name: name,
            source_type: source_type,
            source_id: source_id,
            company_id: companyId,
            meta: {
              title: title || name,
              description: description,
              sort_order: sort_order !== null && sort_order !== undefined && sort_order !== "" ? Number(sort_order) : 0,
              file_label: name,
              original_file_name: file.name,
              file_url: publicUrl,
              file_path: storageFilePath,
              file_size: fileToUpload instanceof File ? fileToUpload.size : fileToUpload.length,
              file_type: finalContentType,
              mime: finalContentType,
              size: fileToUpload instanceof File ? fileToUpload.size : fileToUpload.length,
              type: finalContentType.startsWith('video/') ? 'VIDEO' : (finalContentType.startsWith('image/') ? 'PHOTO' : 'DOCUMENT'),
              storage_provider: settings?.storage_provider || 'Supabase'
            },
            path: publicUrl,
          },
        ])
        .select();

      if (error) {
        console.error("[POST /api/attachment] DB insertion error:", error.message);
        return NextResponse.json({ error: `Failed to insert attachment into database: ${error.message}` }, { status: 500 });
      }

      console.log(`[POST /api/attachment] Successfully uploaded and recorded: ${data?.[0]?.id}`);

      return NextResponse.json({ success: true, attachment: data?.[0] });
    } finally {
      if (tempInputPath) fs.unlink(tempInputPath).catch(() => {});
      if (tempOutputPath) fs.unlink(tempOutputPath).catch(() => {});
    }
  } catch (err: any) {
    console.error("[POST /api/attachment] Exception:", err);
    return NextResponse.json({ error: `Server error during upload: ${err.message || 'Unknown error'}` }, { status: 500 });
  }
});

export const DELETE = withTenant(async (request, { companyId }) => {
  const supabase = isServiceRoleConfigured() ? createAdminClient() : createClient();
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "No ID provided" }, { status: 400 });
  }

  // insp_media (workspace captured) items use ids like "m-12" / "media-12"
  const deleteMediaId = parseMediaId(id);
  if (deleteMediaId !== null) {
    try {
      const { admin, media } = await loadAuthorizedMedia(deleteMediaId, companyId);
      if (!media) return NextResponse.json({ error: "Attachment not found" }, { status: 404 });

      if (media.file_path) {
        const { error: storageErr } = await admin.storage
          .from(MEDIA_BUCKET)
          .remove([toMediaBucketPath(media.file_path)]);
        if (storageErr) console.error("[DELETE] Media storage delete error (non-fatal):", storageErr);
      }

      const { error: delErr } = await admin.from("insp_media").delete().eq("media_id", deleteMediaId);
      if (delErr) return handleSupabaseError(delErr, "Failed to delete media record");
      return NextResponse.json({ success: true });
    } catch (err: any) {
      return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 });
    }
  }

  let attachmentId: number | null = null;
  try {
    attachmentId = Number(id);
    if (isNaN(attachmentId)) {
      return NextResponse.json({ error: "Invalid ID format" }, { status: 400 });
    }

    console.log(`[DELETE] Attempting to delete attachment ID: ${attachmentId}`);

    let query = (supabase as any)
      .from("attachment")
      .select("path, meta, company_id")
      .eq("id", attachmentId);

    if (companyId) {
      query = query.or(`company_id.eq.${companyId},company_id.is.null`);
    }

    const { data: attachment, error: fetchError } = await query.maybeSingle();

    if (!attachment) {
      return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
    }

    const storagePath = (attachment.meta as any)?.file_path || attachment.path;

    if (storagePath) {
      const { data: settings } = await (supabase as any)
        .from("company_settings")
        .select("storage_provider, storage_config")
        .eq("company_id", attachment.company_id || companyId)
        .maybeSingle();

      const handler = await getStorageHandler((settings as any)?.storage_provider, (settings as any)?.storage_config);
      console.log(`[DELETE] Using storage provider: ${(settings as any)?.storage_provider || 'Supabase'}`);
      
      try {
        await handler.delete(storagePath);
      } catch (storageError) {
        console.error("[DELETE] Storage delete error (non-fatal):", storageError);
      }
    }

    let deleteQuery = (supabase as any)
      .from("attachment")
      .delete()
      .eq("id", attachmentId);

    if (companyId) {
      deleteQuery = deleteQuery.or(`company_id.eq.${companyId},company_id.is.null`);
    }

    const { data: deleteResult, error: deleteError } = await deleteQuery.select();

    if (deleteError) {
      console.error(`[DELETE] DB delete error for ID ${attachmentId}:`, deleteError);
      return handleSupabaseError(deleteError, "Failed to delete attachment record");
    }

    if (!deleteResult || deleteResult.length === 0) {
      console.warn(`[DELETE] No rows deleted for ID ${attachmentId}. Possible RLS restriction.`);

      const isMissingServiceKey = !process.env.SUPABASE_SERVICE_ROLE_KEY;
      const errorMessage = isMissingServiceKey
        ? "Delete failed. Permission denied (SUPABASE_SERVICE_ROLE_KEY is missing in .env.local)."
        : "Delete failed. You may not have permission to delete this record.";

      return NextResponse.json(
        { error: errorMessage },
        { status: 403 }
      );
    }

    console.log(`[DELETE] Successfully deleted attachment ID: ${attachmentId}`);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error(`[DELETE] Exception for ID ${attachmentId}:`, err);
    return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 });
  }
});

export const PATCH = withTenant(async (request, { companyId }) => {
  const supabase = isServiceRoleConfigured() ? createAdminClient() : createClient();
  const body = await request.json();
  const { id, title, description, name, sort_order } = body;

  if (!id) {
    return NextResponse.json({ error: "No ID provided" }, { status: 400 });
  }

  // insp_media (workspace captured) items
  const patchMediaId = parseMediaId(id);
  if (patchMediaId !== null) {
    const { admin, media } = await loadAuthorizedMedia(patchMediaId, companyId);
    if (!media) return NextResponse.json({ error: "Attachment not found" }, { status: 404 });

    const newName = String(name ?? title ?? "").trim();
    const currentMeta = media.meta && typeof media.meta === "object" ? media.meta : {};
    const updatedMeta = {
      ...currentMeta,
      ...(title !== undefined ? { title } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(sort_order !== undefined ? { sort_order: Number(sort_order) } : {}),
    };

    const updatePayload: any = { meta: updatedMeta };
    if (newName) updatePayload.name = newName;

    const { error: mediaErr } = await admin
      .from("insp_media")
      .update(updatePayload)
      .eq("media_id", patchMediaId);
    if (mediaErr) return handleSupabaseError(mediaErr, "Failed to update media");
    return NextResponse.json({ success: true });
  }

  // 1. Fetch current attachment
  let query = (supabase as any)
    .from("attachment")
    .select("id, meta, name, company_id")
    .eq("id", id);

  if (companyId) {
    query = query.or(`company_id.eq.${companyId},company_id.is.null`);
  }

  const { data: current, error: fetchError } = await query.maybeSingle();

  if (!current) {
    return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
  }

  const currentMeta = typeof current.meta === "object" && current.meta !== null ? current.meta : {};
  const updatedMeta = {
    ...currentMeta,
    title: title !== undefined ? title : currentMeta.title,
    description: description !== undefined ? description : currentMeta.description,
    sort_order: sort_order !== undefined ? Number(sort_order) : currentMeta.sort_order,
  };

  const { data, error } = await (supabase as any)
    .from("attachment")
    .update({
      name: name || current.name || title || "Attachment",
      meta: updatedMeta,
      ...(companyId && !current.company_id ? { company_id: companyId } : {})
    })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return handleSupabaseError(error, "Failed to update attachment");
  }

  return NextResponse.json({ success: true, data });
});

export const PUT = withTenant(async (request, { companyId }) => {
  const useAdmin = !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabase = useAdmin ? createAdminClient() : createClient();
  
  try {
    const formData = await (request as any).formData();
    const id = formData.get("id") as string;
    const filePath = formData.get("filePath") as string;
    const file = formData.get("file") as File;

    // insp_media (workspace captured) items: overwrite the stored object in place
    const putMediaId = parseMediaId(id);
    if (putMediaId !== null) {
      if (!file) return NextResponse.json({ error: "Missing file" }, { status: 400 });

      const { admin, media } = await loadAuthorizedMedia(putMediaId, companyId);
      if (!media || !media.file_path) {
        return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
      }

      const existingIsVideo = String(media.media_type || "").toLowerCase().includes("video");
      const newIsVideo = String(file.type || "").startsWith("video/");
      const newIsImage = String(file.type || "").startsWith("image/");
      if ((existingIsVideo && !newIsVideo) || (!existingIsVideo && !newIsImage)) {
        return NextResponse.json(
          { error: `Replacement must be the same type (${existingIsVideo ? "video" : "photo"})` },
          { status: 400 }
        );
      }

      const { error: upErr } = await admin.storage
        .from(MEDIA_BUCKET)
        .upload(toMediaBucketPath(media.file_path), Buffer.from(await file.arrayBuffer()), {
          upsert: true,
          contentType: file.type,
        });
      if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });

      // Touch the row so realtime subscribers (Captured Events) refresh, updating file_name if new file
      const updateData: any = {};
      if (file.name) updateData.file_name = file.name;
      await admin.from("insp_media").update(updateData).eq("media_id", putMediaId);
      return NextResponse.json({ success: true, url: media.file_path });
    }

    if (!id || !file) {
      return NextResponse.json({ error: "Missing id or file" }, { status: 400 });
    }

    const attachmentId = Number(id);
    if (isNaN(attachmentId)) {
      return NextResponse.json({ error: "Invalid attachment id" }, { status: 400 });
    }

    let query = (supabase as any)
      .from("attachment")
      .select("id, meta, path, name, company_id")
      .eq("id", attachmentId);

    if (companyId) {
      query = query.or(`company_id.eq.${companyId},company_id.is.null`);
    }

    const { data: currentAttachment } = await query.maybeSingle();

    if (!currentAttachment) {
      return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
    }

    const rawOldPath = filePath || currentAttachment.meta?.file_path || currentAttachment.path;
    let relativePath = rawOldPath;
    if (rawOldPath && typeof rawOldPath === "string" && rawOldPath.startsWith("http")) {
      const parts = rawOldPath.split("/");
      const bucketIndex = parts.indexOf("attachments");
      if (bucketIndex !== -1 && bucketIndex < parts.length - 1) {
        relativePath = parts.slice(bucketIndex + 1).join("/");
      }
    }

    const adminClient = createAdminClient();
    const { data: settings } = await adminClient
      .from("company_settings" as any)
      .select("storage_provider, storage_config")
      .eq("company_id", companyId)
      .single() as any;

    const handler = await getStorageHandler(settings?.storage_provider || "Supabase", settings?.storage_config);

    if (relativePath) {
      try {
        console.log(`[PUT /api/attachment] Deleting old file: ${relativePath}`);
        await handler.delete(relativePath);
      } catch (err) {
        console.warn(`[PUT /api/attachment] Deletion failed (may be expected):`, err);
      }
    }

    const originalFileExt = file.name.includes(".") ? file.name.split(".").pop() : "bin";
    const incompatibleFormats = ["wmv", "mkv", "avi", "asf", "flv"];
    const needsTranscoding = incompatibleFormats.includes(originalFileExt?.toLowerCase() || "");

    let fileToUpload: Buffer | File = file;
    let finalFileExt = originalFileExt;
    let finalContentType = file.type;
    let tempInputPath = "";
    let tempOutputPath = "";

    try {
      if (needsTranscoding) {
        console.log(`[PUT /api/attachment] Incompatible format detected (${originalFileExt}). Starting transcoding...`);
        try {
          const tempDir = os.tmpdir();
          const safeExt = (originalFileExt || "wmv").replace(/[^a-zA-Z0-9]/g, "");
          tempInputPath = path.join(tempDir, `edit-input-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${safeExt}`);
          tempOutputPath = path.join(tempDir, `edit-output-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.mp4`);

          const buffer = Buffer.from(await file.arrayBuffer());
          await fs.writeFile(tempInputPath, buffer);

          console.log(`[PUT /api/attachment] Running FFmpeg: ${tempInputPath} -> ${tempOutputPath}`);
          await execFileAsync("ffmpeg", [
            "-i", tempInputPath,
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "23",
            "-c:a", "aac",
            "-b:a", "128k",
            "-y", tempOutputPath
          ]);

          fileToUpload = await fs.readFile(tempOutputPath);
          finalFileExt = "mp4";
          finalContentType = "video/mp4";
          console.log(`[PUT /api/attachment] Transcoding complete. New size: ${fileToUpload instanceof File ? fileToUpload.size : fileToUpload.length}`);
        } catch (transcodeErr) {
          console.error("[PUT /api/attachment] Transcoding failed:", transcodeErr);
          fileToUpload = Buffer.from(await file.arrayBuffer());
        }
      } else {
        fileToUpload = Buffer.from(await file.arrayBuffer());
      }

      const newFileName = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}_edited.${finalFileExt}`;
      
      console.log(`[PUT /api/attachment] Uploading edited file to ${settings?.storage_provider || "Supabase"}...`);
      
      const { publicUrl, filePath: storageFilePath } = await handler.upload(fileToUpload, newFileName, finalContentType);

      const title = formData.get("title") as string | null;
      const description = formData.get("description") as string | null;
      const sort_order = formData.get("sort_order") as string | null;

      const updatedMeta = {
        ...((currentAttachment as any)?.meta as object || {}),
        file_path: storageFilePath,
        file_url: publicUrl,
        file_type: finalContentType,
        mime: finalContentType,
        original_file_name: file.name || (currentAttachment as any)?.meta?.original_file_name,
        file_size: fileToUpload instanceof File ? fileToUpload.size : fileToUpload.length,
        size: fileToUpload instanceof File ? fileToUpload.size : fileToUpload.length,
        type: finalContentType.startsWith('video/') ? 'VIDEO' : (finalContentType.startsWith('image/') ? 'PHOTO' : 'DOCUMENT'),
        ...(title !== null && title !== undefined ? { title } : {}),
        ...(description !== null && description !== undefined ? { description } : {}),
        ...(sort_order !== null && sort_order !== undefined && sort_order !== "" ? { sort_order: Number(sort_order) } : {}),
      };

      const updatePayload: any = {
        path: publicUrl,
        meta: updatedMeta
      };
      if (title) updatePayload.name = title;

      const { error: dbError } = await (supabase as any)
        .from("attachment")
        .update(updatePayload)
        .eq("id", attachmentId);

      if (dbError) {
        console.error("Failed to update database record after upload:", dbError);
        return handleSupabaseError(dbError, "Failed to update attachment record with new file");
      }

      return NextResponse.json({ success: true, url: publicUrl });
    } finally {
      if (tempInputPath) fs.unlink(tempInputPath).catch(() => {});
      if (tempOutputPath) fs.unlink(tempOutputPath).catch(() => {});
    }
  } catch (err: any) {
    console.error("Exception in PUT /api/attachment:", err);
    return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 });
  }
});
