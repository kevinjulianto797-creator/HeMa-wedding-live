/**
 * ============================================================================
 * GOOGLE APPS SCRIPT: AUTO-SETUP DATABASE & GOOGLE DRIVE INTEGRATION
 * PROYEK: HeMa Wedding Live Moments (Photobooth + Ucapan + Resumable Video)
 * ============================================================================
 *
 * FITUR:
 * 1. Setup Database Otomatis: 3 Sheet rapi (Galeri_Media, Ucapan_Doa, Pengaturan_Acara).
 * 2. Setup Google Drive Otomatis: Folder utama "HeMa Wedding Live - Master Media"
 *    dengan 3 subfolder (01_Foto_Fotografer, 02_Momen_Tamu, 03_Voice_Notes_Audio).
 * 3. Upload Instan (Foto Berbingkai, Boomerang, Video Kecil, Voice Note, Background Hero).
 * 4. Google Drive Resumable Upload (video besar s/d 5 menit langsung dari HP tamu ke Drive!).
 * 5. Metadata Lengkap: Visibilitas (Publik/Privat), Device ID, Ucapan, Voice Note,
 *    Jumlah Like, Layout (Polaroid/2 Strip), Tema Frame (White/Dark), & Hashtag/Hero BG.
 *
 * CARA PAKAI:
 * 1. Buat Google Spreadsheet baru di Google Drive Anda.
 * 2. Klik menu: Ekstensi > Apps Script.
 * 3. Hapus semua isi Code.gs, lalu paste seluruh script ini & Simpan (Ctrl + S).
 * 4. Reload Spreadsheet → klik menu "💍 HeMa Wedding" > "⚙️ Setup Database & Folder Drive Otomatis".
 * 5. Klik "Terapkan (Deploy)" > "Kelola Penerapan" (atau "Penerapan Baru") > Aplikasi Web (Web App):
 *    - Jalankan sebagai: "Saya" (Akun Google Anda)
 *    - Yang memiliki akses: "Siapa saja" (Anyone)
 *    (Saat pertama kali memakai Resumable Upload, Google akan meminta izin akses Drive.)
 * 6. Salin URL Web App (/exec) ke Panel Admin aplikasi.
 */

var MEDIA_HEADERS = [[
  "Timestamp",
  "Nama Pengunggah",
  "Peran (Role)",
  "Kategori Momen",
  "Caption / Ucapan",
  "Tipe Media",
  "Link File di Google Drive",
  "Layout",
  "Tema Frame",
  "Visibilitas",
  "Device ID",
  "Link Audio Ucapan",
  "Durasi Audio (d)",
  "Jumlah Like",
  "Moment ID"
]];

var WISH_HEADERS = [[
  "Timestamp",
  "Nama Pengirim",
  "Hubungan",
  "Tipe",
  "Durasi VN (detik)",
  "Pesan Doa / Transkrip",
  "Link File Audio di Drive"
]];

// 1. Menu Otomatis di Google Sheets
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('💍 HeMa Wedding')
    .addItem('⚙️ Setup Database & Folder Drive Otomatis', 'setupDatabase')
    .addItem('📁 Buka Folder Google Drive Media', 'openDriveFolder')
    .addItem('ℹ️ Cek Info Webhook', 'showWebhookInfo')
    .addToUi();
}

// 2. Setup Database & Folder Drive Otomatis Sekali Klik
function setupDatabase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ui = SpreadsheetApp.getUi();

  try {
    var rootFolderName = "HeMa Wedding Live - Master Media";
    var rootFolders = DriveApp.getFoldersByName(rootFolderName);
    var rootFolder = rootFolders.hasNext() ? rootFolders.next() : DriveApp.createFolder(rootFolderName);
    rootFolder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    var photoFolder = getOrCreateSubfolder(rootFolder, "01_Foto_Fotografer");
    var guestFolder = getOrCreateSubfolder(rootFolder, "02_Momen_Tamu");
    var voiceFolder = getOrCreateSubfolder(rootFolder, "03_Voice_Notes_Audio");

    var props = PropertiesService.getScriptProperties();
    props.setProperty("ROOT_FOLDER_ID", rootFolder.getId());
    props.setProperty("FOTO_FOLDER_ID", photoFolder.getId());
    props.setProperty("TAMU_FOLDER_ID", guestFolder.getId());
    props.setProperty("VOICE_FOLDER_ID", voiceFolder.getId());

    // Sheet 1: Galeri_Media (15 kolom lengkap, backward-compatible)
    var sheetMedia = getOrCreateSheetWithHeaders(ss, "Galeri_Media", MEDIA_HEADERS);
    ensureMediaHeaderCols_(sheetMedia);

    // Sheet 2: Ucapan_Doa
    getOrCreateSheetWithHeaders(ss, "Ucapan_Doa", WISH_HEADERS);

    // Sheet 3: Pengaturan_Acara
    var sheetPengaturan = getOrCreateSheet(ss, "Pengaturan_Acara");
    if (sheetPengaturan.getLastRow() === 0) {
      var settingHeaders = [["Key", "Value"]];
      var defaultSettings = [
        ["groomName", "Cecep"],
        ["brideName", "Memey"],
        ["coupleTitle", "Cecep & Memey"],
        ["initials", "CM"],
        ["hashtag", "#CecepMemeyWedding"],
        ["eventStatus", "Acara sedang berlangsung!"],
        ["heroBgUrl", ""],
        ["weddingDateFormatted", "Minggu, 18 Oktober 2026"],
        ["weddingDateRaw", "2026-10-18"],
        ["venueName", "Grand Ballroom Hotel Mulia"],
        ["venueAddress", "Jl. Asia Afrika Senayan, Gelora, Jakarta Pusat"],
        ["akadTime", "08:00 - 10:00 WIB"],
        ["receptionTime", "11:00 - 14:00 WIB"],
        ["welcomeMessage", "Bagikan momen terbaik dan doa restu terbaik Anda untuk hari bahagia kami."]
      ];
      sheetPengaturan.getRange(1, 1, 1, 2).setValues(settingHeaders);
      formatSheetHeader(sheetPengaturan, 2);
      sheetPengaturan.getRange(2, 1, defaultSettings.length, 2).setValues(defaultSettings);
    }

    var defaultSheet = ss.getSheetByName("Sheet1");
    if (defaultSheet && ss.getSheets().length > 1) {
      ss.deleteSheet(defaultSheet);
    }

    ui.alert(
      "Setup Berhasil!",
      "Database Google Sheets & Folder Drive siap digunakan!\n\n" +
      "Sheet:\n• Galeri_Media (15 kolom)\n• Ucapan_Doa\n• Pengaturan_Acara\n\n" +
      "Folder Drive:\n" + rootFolderName + "\n" +
      "├── 01_Foto_Fotografer\n├── 02_Momen_Tamu\n└── 03_Voice_Notes_Audio\n\n" +
      "Silakan Deploy sebagai Aplikasi Web (akses: Siapa saja) dan salin URL /exec ke Panel Admin.",
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert("Gagal Setup: " + err.toString());
  }
}

// 3. Webhook Receiver (doPost)
function doPost(e) {
  try {
    var data = {};
    if (e && e.postData && e.postData.contents) {
      try {
        data = JSON.parse(e.postData.contents);
      } catch (errJson) {
        data = e.parameter || {};
      }
    } else if (e && e.parameter) {
      data = e.parameter;
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();

    // 0. TEST KONEKSI
    if (data.action === "TEST_CONNECTION") {
      return sendJsonResponse({
        status: "success",
        type: "test",
        spreadsheetName: ss.getName(),
        message: "Koneksi berhasil! Web App terhubung ke Spreadsheet: " + ss.getName()
      });
    }

    // A. UPLOAD MEDIA (Foto Berbingkai / Boomerang / Video Kecil + Optional Voice Note)
    if (data.action === "UPLOAD_MEDIA") {
      var sheetMedia = getOrCreateSheetWithHeaders(ss, "Galeri_Media", MEDIA_HEADERS);
      ensureMediaHeaderCols_(sheetMedia);

      var driveMediaUrl = "-";
      var fileId = "";
      var isVideo = (data.type === "video" || data.type === "boomerang" || (data.mimeType && String(data.mimeType).indexOf("video") >= 0));

      if (data.fileBase64) {
        try {
          var targetFolder = getTargetMediaFolder(data.uploaderRole);
          var mime = data.mimeType || (isVideo ? "video/mp4" : "image/jpeg");
          var ext = mime.indexOf("webm") >= 0 ? ".webm" : (mime.indexOf("png") >= 0 ? ".png" : (isVideo ? ".mp4" : ".jpg"));
          var prefix = data.uploaderRole === "photographer" ? "OFFICIAL_" : (data.type === "boomerang" ? "BOOM_" : (isVideo ? "VIDEO_" : "MOMEN_"));
          var mediaFileName = prefix + sanitizeName(data.uploaderName) + "_" + Date.now() + ext;

          var decodedMedia = Utilities.base64Decode(data.fileBase64);
          var mediaBlob = Utilities.newBlob(decodedMedia, mime, mediaFileName);
          var mediaFile = targetFolder.createFile(mediaBlob);
          mediaFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
          fileId = mediaFile.getId();
          driveMediaUrl = isVideo
            ? ("https://drive.google.com/file/d/" + fileId + "/preview")
            : ("https://lh3.googleusercontent.com/d/" + fileId);
        } catch (errDrive) {
          console.error("Gagal simpan media ke Drive:", errDrive);
          return sendJsonResponse({ status: "error", message: errDrive.toString() });
        }
      }

      // Optional lampiran Voice Note ucapan
      var driveAudioUrl = saveAudioBase64IfPresent_(data.audioBase64, data.audioMimeType, data.uploaderName);

      var momentId = data.momentId || ("mmt_" + Date.now() + "_" + Math.floor(Math.random() * 10000));
      sheetMedia.appendRow([
        new Date(data.timestamp || new Date()),
        data.uploaderName || "Anonim",
        data.uploaderRole || "guest",
        data.category || "Momen Bahagia",
        data.caption || data.wishText || "",
        data.type || "photo",
        driveMediaUrl,
        data.layout || "polaroid",
        data.frameTheme || "dark",
        data.visibility || "public",
        data.deviceId || "",
        driveAudioUrl,
        Number(data.audioDuration || 0),
        Number(data.likes || 0),
        momentId
      ]);

      // Jika ada ucapan teks/voice, ikut catat juga ke Ucapan_Doa supaya rapi di export
      if ((data.caption || driveAudioUrl !== "-") && data.syncToWishes !== false) {
        appendWishSummary_(ss, data, driveAudioUrl);
      }

      return sendJsonResponse({
        status: "success",
        type: "media",
        momentId: momentId,
        driveUrl: driveMediaUrl,
        audioDriveUrl: driveAudioUrl,
        fileId: fileId
      });
    }

    // B. INIT RESUMABLE UPLOAD (POST fallback; GET juga didukung agar 100% CORS-readable)
    if (data.action === "INIT_RESUMABLE_UPLOAD") {
      return handleInitResumableUpload_(data);
    }

    // C. COMPLETE RESUMABLE UPLOAD (mencatat file video yang selesai di-upload langsung ke Drive)
    if (data.action === "COMPLETE_MEDIA_UPLOAD") {
      var sheetDone = getOrCreateSheetWithHeaders(ss, "Galeri_Media", MEDIA_HEADERS);
      ensureMediaHeaderCols_(sheetDone);

      var doneFileId = String(data.fileId || "").trim();
      if (!doneFileId) {
        return sendJsonResponse({ status: "error", message: "fileId tidak ditemukan." });
      }

      try {
        var uploadedFile = DriveApp.getFileById(doneFileId);
        uploadedFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (errShare) {
        console.warn("Gagal set sharing file:", errShare);
      }

      var videoUrl = "https://drive.google.com/file/d/" + doneFileId + "/preview";
      var doneAudioUrl = saveAudioBase64IfPresent_(data.audioBase64, data.audioMimeType, data.uploaderName);
      var doneMomentId = data.momentId || ("mmt_" + Date.now() + "_" + Math.floor(Math.random() * 10000));

      // Cek duplikasi Moment ID sebelum append
      if (!findMediaRowByMomentId_(sheetDone, doneMomentId)) {
        sheetDone.appendRow([
          new Date(data.timestamp || new Date()),
          data.uploaderName || "Anonim",
          data.uploaderRole || "guest",
          data.category || "Video Momen",
          data.caption || data.wishText || "",
          data.type || "video",
          videoUrl,
          data.layout || "single",
          data.frameTheme || "dark",
          data.visibility || "public",
          data.deviceId || "",
          doneAudioUrl !== "-" ? doneAudioUrl : (data.audioDriveUrl || "-"),
          Number(data.audioDuration || 0),
          Number(data.likes || 0),
          doneMomentId
        ]);

        if (data.caption || doneAudioUrl !== "-" || (data.audioDriveUrl && data.audioDriveUrl !== "-")) {
          appendWishSummary_(ss, data, doneAudioUrl !== "-" ? doneAudioUrl : (data.audioDriveUrl || "-"));
        }
      }

      return sendJsonResponse({
        status: "success",
        type: "media_completed",
        momentId: doneMomentId,
        fileId: doneFileId,
        driveUrl: videoUrl,
        audioDriveUrl: doneAudioUrl
      });
    }

    // D. UPLOAD VOICE NOTE SAJA (terpisah bila video resumable upload)
    if (data.action === "NEW_WISH") {
      var audioUrl = saveAudioBase64IfPresent_(data.audioBase64, data.mimeType || data.audioMimeType, data.senderName);
      var sheetUcapan = getOrCreateSheetWithHeaders(ss, "Ucapan_Doa", WISH_HEADERS);
      sheetUcapan.appendRow([
        new Date(data.timestamp || new Date()),
        data.senderName || "Anonim",
        data.relationship || "Tamu Acara",
        data.type === "voice" ? "Voice Note (Audio)" : "Pesan Teks",
        Number(data.audioDuration || 0),
        data.message || "",
        audioUrl
      ]);
      return sendJsonResponse({ status: "success", type: "wish", driveUrl: audioUrl });
    }

    // E. TOGGLE LIKE (update counter di Galeri_Media)
    if (data.action === "TOGGLE_LIKE") {
      var likeRes = updateLikeCount_(ss, data.momentId, Number(data.delta || 1));
      return sendJsonResponse(likeRes);
    }

    // F. UPLOAD FOTO BACKGROUND HERO (dari Panel Admin)
    if (data.action === "UPLOAD_HERO_BG" && data.fileBase64) {
      var bgFolder = getTargetMediaFolder("photographer");
      var bgMime = data.mimeType || "image/jpeg";
      var bgFile = bgFolder.createFile(Utilities.newBlob(
        Utilities.base64Decode(data.fileBase64),
        bgMime,
        "HERO_BG_" + Date.now() + (bgMime.indexOf("png") >= 0 ? ".png" : ".jpg")
      ));
      bgFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      var bgUrl = "https://lh3.googleusercontent.com/d/" + bgFile.getId();
      upsertSettingValue_(ss, "heroBgUrl", bgUrl);
      return sendJsonResponse({ status: "success", heroBgUrl: bgUrl, fileId: bgFile.getId() });
    }

    // G. SIMPAN PENGATURAN ACARA
    if (data.action === "SAVE_EVENT_SETTINGS" && data.settings) {
      var sheetPengaturan = getOrCreateSheet(ss, "Pengaturan_Acara");
      var existingMap = readSettingsMap_(sheetPengaturan);
      var s = data.settings;
      var keys = [
        "groomName", "brideName", "coupleTitle", "initials", "hashtag",
        "eventStatus", "heroBgUrl", "weddingDateFormatted", "weddingDateRaw",
        "venueName", "venueAddress", "akadTime", "receptionTime", "welcomeMessage"
      ];
      for (var kIdx = 0; kIdx < keys.length; kIdx++) {
        var key = keys[kIdx];
        if (s[key] !== undefined && s[key] !== null) {
          existingMap[key] = String(s[key]);
        }
      }
      if (!existingMap.coupleTitle) {
        existingMap.coupleTitle = (existingMap.groomName || "") + " & " + (existingMap.brideName || "");
      }

      sheetPengaturan.clear();
      var rows = [];
      for (var i = 0; i < keys.length; i++) {
        rows.push([keys[i], existingMap[keys[i]] || ""]);
      }
      sheetPengaturan.getRange(1, 1, 1, 2).setValues([["Key", "Value"]]);
      formatSheetHeader(sheetPengaturan, 2);
      sheetPengaturan.getRange(2, 1, rows.length, 2).setValues(rows);

      return sendJsonResponse({ status: "success", type: "event_settings_saved", heroBgUrl: existingMap.heroBgUrl || "" });
    }

    return sendJsonResponse({ status: "unknown_action" });
  } catch (error) {
    return sendJsonResponse({ status: "error", message: error.toString() });
  }
}

// 4. Webhook Reader (doGet) — CORS-readable untuk GET_ALL, PING, INIT_RESUMABLE_UPLOAD, TOGGLE_LIKE
function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var action = params.action || "GET_ALL";
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === "PING") {
      return sendJsonResponse({
        status: "success",
        spreadsheetName: ss.getName(),
        message: "Webhook HeMa Wedding Live Aktif!"
      });
    }

    // INIT Resumable Upload via GET (100% bisa dibaca oleh browser HP tanpa kendala CORS!)
    if (action === "INIT_RESUMABLE_UPLOAD") {
      return handleInitResumableUpload_(params);
    }

    // Complete upload via GET (fallback ringan)
    if (action === "COMPLETE_MEDIA_UPLOAD") {
      var sheetDone = getOrCreateSheetWithHeaders(ss, "Galeri_Media", MEDIA_HEADERS);
      ensureMediaHeaderCols_(sheetDone);
      var fId = String(params.fileId || "").trim();
      if (!fId) return sendJsonResponse({ status: "error", message: "fileId kosong." });
      try {
        var f = DriveApp.getFileById(fId);
        f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (errS) {}

      var mId = params.momentId || ("mmt_" + Date.now());
      var vUrl = "https://drive.google.com/file/d/" + fId + "/preview";
      if (!findMediaRowByMomentId_(sheetDone, mId)) {
        sheetDone.appendRow([
          new Date(params.timestamp || new Date()),
          params.uploaderName || "Anonim",
          params.uploaderRole || "guest",
          params.category || "Video Momen",
          params.caption || "",
          params.type || "video",
          vUrl,
          params.layout || "single",
          params.frameTheme || "dark",
          params.visibility || "public",
          params.deviceId || "",
          params.audioDriveUrl || "-",
          Number(params.audioDuration || 0),
          0,
          mId
        ]);
      }
      return sendJsonResponse({ status: "success", momentId: mId, driveUrl: vUrl, fileId: fId });
    }

    // Toggle like via GET (fallback CORS)
    if (action === "TOGGLE_LIKE") {
      return sendJsonResponse(updateLikeCount_(ss, params.momentId, Number(params.delta || 1)));
    }

    // GET_ALL: Ambil Galeri_Media + Ucapan_Doa + Pengaturan_Acara
    var sheetMedia = ss.getSheetByName("Galeri_Media");
    var moments = [];
    if (sheetMedia && sheetMedia.getLastRow() > 1) {
      var lastCol = Math.max(7, Math.min(15, sheetMedia.getLastColumn()));
      var mediaRows = sheetMedia.getRange(2, 1, sheetMedia.getLastRow() - 1, lastCol).getValues();
      for (var i = 0; i < mediaRows.length; i++) {
        var row = mediaRows[i];
        if (row[0] && row[6]) {
          var rawUrl = String(row[6]);
          var imgUrl = rawUrl;
          var fileIdMatch = rawUrl.match(/[-\w]{25,}/);
          var rawType = String(row[5] || "photo").toLowerCase();
          var isVideo = rawType === "video" || rawType === "boomerang";
          var thumbUrl = "";

          if (fileIdMatch) {
            var mediaFileId = fileIdMatch[0];
            thumbUrl = "https://drive.google.com/thumbnail?id=" + mediaFileId + "&sz=w800";
            if (isVideo) {
              imgUrl = "https://drive.google.com/file/d/" + mediaFileId + "/preview";
            } else if (!rawUrl.includes("lh3.googleusercontent.com")) {
              imgUrl = "https://lh3.googleusercontent.com/d/" + mediaFileId;
            }
          }

          var audioRaw = row[11] ? String(row[11]) : "";
          var resolvedAudio = "";
          if (audioRaw && audioRaw !== "-") {
            var aMatch = audioRaw.match(/[-\w]{25,}/);
            if (aMatch) {
              // Sajikan Base64 Data URI hanya untuk audio kecil (<1.5MB) agar GET_ALL tetap ringan & cepat
              try {
                var aFile = DriveApp.getFileById(aMatch[0]);
                if (aFile.getSize() < 1500000) {
                  resolvedAudio = "data:" + (aFile.getMimeType() || "audio/webm") + ";base64," + Utilities.base64Encode(aFile.getBlob().getBytes());
                } else {
                  resolvedAudio = "https://drive.google.com/file/d/" + aMatch[0] + "/preview";
                }
              } catch (errAudio) {
                resolvedAudio = "https://drive.google.com/file/d/" + aMatch[0] + "/preview";
              }
            } else {
              resolvedAudio = audioRaw;
            }
          }

          var rowMomentId = row[14] ? String(row[14]) : ("m_cloud_" + i + "_" + new Date(row[0]).getTime());
          moments.push({
            id: rowMomentId,
            momentId: rowMomentId,
            timestamp: new Date(row[0]).toISOString(),
            uploaderName: String(row[1] || "Anonim"),
            uploaderRole: String(row[2] || "guest"),
            category: String(row[3] || "Momen Bahagia"),
            caption: String(row[4] || ""),
            type: rawType,
            previewUrl: imgUrl,
            driveFileId: fileIdMatch ? fileIdMatch[0] : "",
            thumbnailUrl: thumbUrl,
            layout: String(row[7] || (isVideo ? "single" : "polaroid")),
            frameTheme: String(row[8] || "dark"),
            visibility: String(row[9] || "public").toLowerCase() === "private" ? "private" : "public",
            deviceId: String(row[10] || ""),
            audioUrl: resolvedAudio || null,
            audioDuration: Number(row[12] || 0),
            likes: Number(row[13] || 0),
            synced: true
          });
        }
      }
    }

    // Ucapan_Doa (legacy / export)
    var sheetUcapan = ss.getSheetByName("Ucapan_Doa");
    var wishes = [];
    if (sheetUcapan && sheetUcapan.getLastRow() > 1) {
      var ucapanRows = sheetUcapan.getRange(2, 1, sheetUcapan.getLastRow() - 1, 7).getValues();
      for (var j = 0; j < ucapanRows.length; j++) {
        var uRow = ucapanRows[j];
        if (uRow[0]) {
          wishes.push({
            id: "w_cloud_" + j + "_" + new Date(uRow[0]).getTime(),
            timestamp: new Date(uRow[0]).toISOString(),
            senderName: String(uRow[1] || "Anonim"),
            relationship: String(uRow[2] || "Tamu Acara"),
            type: (uRow[3] && String(uRow[3]).indexOf("Voice") >= 0) ? "voice" : "text",
            audioDuration: Number(uRow[4] || 0),
            message: String(uRow[5] || ""),
            audioUrl: (uRow[6] && uRow[6] !== "-") ? String(uRow[6]) : null,
            synced: true
          });
        }
      }
    }

    var sheetPengaturan = ss.getSheetByName("Pengaturan_Acara");
    var eventSettings = sheetPengaturan ? readSettingsMap_(sheetPengaturan) : null;

    return sendJsonResponse({
      status: "success",
      settings: eventSettings,
      moments: moments,
      wishes: wishes
    });
  } catch (err) {
    return sendJsonResponse({ status: "error", message: err.toString() });
  }
}

// --- HELPER: RESUMABLE UPLOAD GOOGLE DRIVE ---
function handleInitResumableUpload_(params) {
  var fileName = String(params.fileName || ("VIDEO_" + Date.now() + ".mp4"));
  var mimeType = String(params.mimeType || "video/mp4");
  var fileSize = Number(params.fileSize || 0);
  var origin = String(params.origin || "");
  var targetFolder = getTargetMediaFolder(params.uploaderRole || "guest");

  var headers = {
    "Authorization": "Bearer " + ScriptApp.getOAuthToken(),
    "Content-Type": "application/json; charset=UTF-8",
    "X-Upload-Content-Type": mimeType
  };
  if (fileSize > 0) {
    headers["X-Upload-Content-Length"] = String(fileSize);
  }
  if (origin) {
    headers["Origin"] = origin;
  }

  var metadata = {
    name: fileName,
    mimeType: mimeType,
    parents: [targetFolder.getId()]
  };

  var res = UrlFetchApp.fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType",
    {
      method: "post",
      headers: headers,
      payload: JSON.stringify(metadata),
      muteHttpExceptions: true
    }
  );

  var code = res.getResponseCode();
  var resHeaders = res.getAllHeaders();
  var uploadUrl = resHeaders["Location"] || resHeaders["location"] || "";

  if (code >= 200 && code < 300 && uploadUrl) {
    return sendJsonResponse({
      status: "success",
      uploadUrl: uploadUrl,
      folderId: targetFolder.getId()
    });
  }

  return sendJsonResponse({
    status: "error",
    code: code,
    message: "Gagal membuat sesi upload Google Drive: " + res.getContentText()
  });
}

function saveAudioBase64IfPresent_(audioBase64, audioMimeType, senderName) {
  if (!audioBase64) return "-";
  try {
    var voiceFolder = getVoiceNotesFolder();
    var mime = audioMimeType || "audio/webm";
    var ext = mime.indexOf("mp4") >= 0 ? ".m4a" : (mime.indexOf("ogg") >= 0 ? ".ogg" : ".webm");
    var fileName = "VN_" + sanitizeName(senderName) + "_" + Date.now() + ext;
    var file = voiceFolder.createFile(Utilities.newBlob(Utilities.base64Decode(audioBase64), mime, fileName));
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return "https://docs.google.com/uc?export=download&id=" + file.getId();
  } catch (errAudio) {
    console.error("Gagal simpan audio:", errAudio);
    return "-";
  }
}

function appendWishSummary_(ss, data, driveAudioUrl) {
  try {
    var sheetUcapan = getOrCreateSheetWithHeaders(ss, "Ucapan_Doa", WISH_HEADERS);
    var hasAudio = driveAudioUrl && driveAudioUrl !== "-";
    sheetUcapan.appendRow([
      new Date(data.timestamp || new Date()),
      data.uploaderName || data.senderName || "Anonim",
      data.visibility === "private" ? "Privat" : "Publik",
      hasAudio ? "Voice Note (Audio)" : "Pesan Teks",
      Number(data.audioDuration || 0),
      data.caption || data.wishText || "",
      hasAudio ? driveAudioUrl : "-"
    ]);
  } catch (e) {
    console.warn("appendWishSummary error:", e);
  }
}

function updateLikeCount_(ss, momentId, delta) {
  if (!momentId) return { status: "error", message: "momentId kosong." };
  var sheet = ss.getSheetByName("Galeri_Media");
  if (!sheet || sheet.getLastRow() < 2) return { status: "not_found" };
  ensureMediaHeaderCols_(sheet);
  var rowIdx = findMediaRowByMomentId_(sheet, momentId);
  if (!rowIdx) return { status: "not_found" };
  var cell = sheet.getRange(rowIdx, 14);
  var current = Number(cell.getValue() || 0);
  var next = Math.max(0, current + (isNaN(delta) ? 1 : delta));
  cell.setValue(next);
  return { status: "success", momentId: momentId, likes: next };
}

function findMediaRowByMomentId_(sheet, momentId) {
  if (!sheet || !momentId || sheet.getLastRow() < 2) return 0;
  var col = Math.max(15, sheet.getLastColumn());
  var ids = sheet.getRange(2, 15, sheet.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(momentId)) {
      return i + 2;
    }
  }
  return 0;
}

function ensureMediaHeaderCols_(sheet) {
  if (sheet.getLastColumn() < MEDIA_HEADERS[0].length) {
    sheet.getRange(1, 1, 1, MEDIA_HEADERS[0].length).setValues(MEDIA_HEADERS);
    formatSheetHeader(sheet, MEDIA_HEADERS[0].length);
  }
}

function readSettingsMap_(sheet) {
  var map = {};
  if (sheet && sheet.getLastRow() > 1) {
    var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues();
    for (var i = 0; i < rows.length; i++) {
      var k = String(rows[i][0] || "").trim();
      if (k) map[k] = rows[i][1];
    }
  }
  return map;
}

function upsertSettingValue_(ss, key, value) {
  var sheet = getOrCreateSheet(ss, "Pengaturan_Acara");
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, 2).setValues([["Key", "Value"]]);
    formatSheetHeader(sheet, 2);
  }
  var rows = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues() : [];
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === String(key)) {
      sheet.getRange(i + 2, 2).setValue(value);
      return;
    }
  }
  sheet.appendRow([key, value]);
}

// --- HELPER UMUM ---
function formatSheetHeader(sheet, numCols) {
  var headerRange = sheet.getRange(1, 1, 1, numCols);
  headerRange
    .setBackground("#0A192F")
    .setFontColor("#D4AF37")
    .setFontWeight("bold")
    .setFontSize(10)
    .setHorizontalAlignment("center");
  sheet.setFrozenRows(1);
  sheet.setRowHeight(1, 32);
  for (var i = 1; i <= numCols; i++) {
    sheet.autoResizeColumn(i);
  }
}

function getOrCreateSheetWithHeaders(ss, sheetName, headers) {
  var s = ss.getSheetByName(sheetName);
  if (!s) {
    s = ss.insertSheet(sheetName);
    s.getRange(1, 1, headers.length, headers[0].length).setValues(headers);
    formatSheetHeader(s, headers[0].length);
  } else if (s.getLastRow() === 0) {
    s.getRange(1, 1, headers.length, headers[0].length).setValues(headers);
    formatSheetHeader(s, headers[0].length);
  }
  return s;
}

function getTargetMediaFolder(role) {
  var props = PropertiesService.getScriptProperties();
  var folderKey = (role === "photographer") ? "FOTO_FOLDER_ID" : "TAMU_FOLDER_ID";
  var folderId = props.getProperty(folderKey);
  if (folderId) {
    try { return DriveApp.getFolderById(folderId); } catch (e) {}
  }
  var subName = (role === "photographer") ? "01_Foto_Fotografer" : "02_Momen_Tamu";
  var rootFolder = getOrCreateRootFolder_();
  var sub = getOrCreateSubfolder(rootFolder, subName);
  try { props.setProperty(folderKey, sub.getId()); } catch (e) {}
  return sub;
}

function getVoiceNotesFolder() {
  var props = PropertiesService.getScriptProperties();
  var folderId = props.getProperty("VOICE_FOLDER_ID");
  if (folderId) {
    try { return DriveApp.getFolderById(folderId); } catch (e) {}
  }
  var rootFolder = getOrCreateRootFolder_();
  var sub = getOrCreateSubfolder(rootFolder, "03_Voice_Notes_Audio");
  try { props.setProperty("VOICE_FOLDER_ID", sub.getId()); } catch (e) {}
  return sub;
}

function getOrCreateRootFolder_() {
  var rootName = "HeMa Wedding Live - Master Media";
  var rootIter = DriveApp.getFoldersByName(rootName);
  var rootFolder = rootIter.hasNext() ? rootIter.next() : DriveApp.createFolder(rootName);
  rootFolder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return rootFolder;
}

function getOrCreateSheet(ss, sheetName) {
  var s = ss.getSheetByName(sheetName);
  if (!s) s = ss.insertSheet(sheetName);
  return s;
}

function getOrCreateSubfolder(parentFolder, subfolderName) {
  var iter = parentFolder.getFoldersByName(subfolderName);
  if (iter.hasNext()) return iter.next();
  var sub = parentFolder.createFolder(subfolderName);
  sub.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return sub;
}

function sanitizeName(name) {
  if (!name) return "Anonim";
  return String(name).replace(/[^a-zA-Z0-9]/g, "_").substring(0, 20);
}

function openDriveFolder() {
  var props = PropertiesService.getScriptProperties();
  var rootId = props.getProperty("ROOT_FOLDER_ID");
  if (rootId) {
    var folder = DriveApp.getFolderById(rootId);
    SpreadsheetApp.getUi().alert("Link Google Drive:", folder.getUrl(), SpreadsheetApp.getUi().ButtonSet.OK);
  } else {
    SpreadsheetApp.getUi().alert("Jalankan setup database otomatis terlebih dahulu!");
  }
}

function showWebhookInfo() {
  SpreadsheetApp.getUi().alert(
    "Cara Mendapatkan Webhook URL:",
    "1. Klik tombol 'Terapkan' (Deploy) di kanan atas editor Apps Script.\n" +
    "2. Pilih 'Penerapan Baru' (New Deployment) atau Edit > Versi Baru.\n" +
    "3. Pilih jenis: 'Aplikasi Web' (Web App) — bukan Library/Pustaka.\n" +
    "4. 'Jalankan sebagai': Saya.\n" +
    "5. 'Yang memiliki akses': Siapa saja (Anyone).\n" +
    "6. Salin URL (/exec) ke Panel Admin aplikasi Anda.",
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

function sendJsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
