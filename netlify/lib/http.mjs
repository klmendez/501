const headers = { "Cache-Control": "no-store" };

export const json = (data) => Response.json(data, { headers });
export const fail = (status, error, extra = {}) => Response.json({ error, ...extra }, { status, headers });

// Condición de escritura de Netlify Blobs: falla si otra ventana guardó antes.
export const writeOptions = (snapshot) => snapshot ? snapshot.etag ? { onlyIfMatch: snapshot.etag } : {} : { onlyIfNew: true };

export async function readBody(request, limit) {
  const body = await request.text();
  if (body.length > limit) return { response: fail(413, "La solicitud es demasiado grande.") };
  try {
    const data = JSON.parse(body);
    if (data && typeof data === "object") return { data };
  } catch { /* se responde abajo */ }
  return { response: fail(400, "Datos no válidos.") };
}
