const MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif'
};

function readUint16(view, offset) {
  return view.getUint16(offset, true);
}

function readUint32(view, offset) {
  return view.getUint32(offset, true);
}

async function inflateRawIfNeeded(bytes, method) {
  if (method === 0) return bytes;
  if (method === 8 && typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }
  throw new Error('Método de compresión .osk no soportado en este navegador');
}

function bytesToDataUrl(bytes, mime) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

export async function parseOskFile(file) {
  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);
  const decoder = new TextDecoder('utf-8');

  let eocdOffset = -1;
  const minOffset = Math.max(0, view.byteLength - 65557);
  for (let i = view.byteLength - 22; i >= minOffset; i--) {
    if (readUint32(view, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error('Archivo .osk inválido');

  const entryCount = readUint16(view, eocdOffset + 10);
  let cdOffset = readUint32(view, eocdOffset + 16);

  const imagesByName = new Map();

  for (let i = 0; i < entryCount; i++) {
    if (readUint32(view, cdOffset) !== 0x02014b50) break;
    const method = readUint16(view, cdOffset + 10);
    const compSize = readUint32(view, cdOffset + 20);
    const nameLen = readUint16(view, cdOffset + 28);
    const extraLen = readUint16(view, cdOffset + 30);
    const commentLen = readUint16(view, cdOffset + 32);
    const localHeaderOffset = readUint32(view, cdOffset + 42);

    const rawName = decoder.decode(new Uint8Array(buffer, cdOffset + 46, nameLen));
    const cleanName = rawName.replace(/\\/g, '/').split('/').pop().toLowerCase();
    const ext = cleanName.split('.').pop();

    if (MIME_BY_EXT[ext] && compSize > 0 && localHeaderOffset + 30 <= view.byteLength) {
      const localNameLen = readUint16(view, localHeaderOffset + 26);
      const localExtraLen = readUint16(view, localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      if (dataStart + compSize <= view.byteLength) {
        try {
          const compBytes = new Uint8Array(buffer, dataStart, compSize);
          const rawBytes = await inflateRawIfNeeded(compBytes, method);
          imagesByName.set(cleanName, bytesToDataUrl(rawBytes, MIME_BY_EXT[ext]));
        } catch {
          // Si una imagen interna falla, seguimos con el resto del pack
        }
      }
    }

    cdOffset += 46 + nameLen + extraLen + commentLen;
  }

  const pickByCandidates = (candidates) => {
    for (const name of candidates) {
      if (imagesByName.has(name)) return imagesByName.get(name);
    }
    return null;
  };

  const fallbackNote = pickByCandidates([
    'hitcircle.png',
    'hitcircle@2x.png',
    'mania-note1.png',
    'mania-note2.png'
  ]);

  const notes = [0, 1, 2, 3].map((lane) =>
    pickByCandidates([
      `mania-note${lane + 1}@2x.png`,
      `mania-note${lane + 1}.png`,
      `mania-key${lane + 1}.png`,
      fallbackNote
    ])
  );

  const fallbackRec = pickByCandidates([
    'mania-stage-hint.png',
    'hitcircleoverlay.png',
    fallbackNote
  ]);

  const receptors = [0, 1, 2, 3].map((lane) =>
    pickByCandidates([
      `mania-key${lane + 1}d.png`,
      `mania-key${lane + 1}d@2x.png`,
      `mania-key${lane + 1}.png`,
      `mania-note${lane + 1}.png`,
      fallbackRec
    ])
  );

  const loadedNotesCount = notes.filter(Boolean).length;
  const loadedRecCount = receptors.filter(Boolean).length;

  if (loadedNotesCount === 0 && loadedRecCount === 0) {
    throw new Error('El .osk no contenía imágenes de notas/carriles reconocibles');
  }

  return {
    name: file.name.replace(/\.osk$/i, ''),
    notes,
    receptors,
    summary: `${loadedNotesCount}/4 notas · ${loadedRecCount}/4 receptores`
  };
}
