export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    if (!env.GEMINI_API_KEY) {
      return new Response(
        JSON.stringify({ ok: false, error: 'GEMINI_API_KEY not configured on Cloudflare.' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const body = await request.json();
    const { imageBase64, mimeType, prompt } = body || {};
    if (!imageBase64) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Missing imageBase64' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const passportPrompt = prompt || (
      "Please edit this photo to make it a professional UK passport photo with a completely pure plain white (#FFFFFF) background. " +
      "Remove the original background cleanly. Fix lighting, remove harsh shadows on the face and behind the head, and ensure the image meets official passport requirements. " +
      "Keep the person's face, facial features, expression, clothes, and hair completely natural and unchanged—do not alter their identity, face shape, eyes, nose, mouth, hair, or clothing."
    );

    const model = env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`;

    const apiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: passportPrompt },
              {
                inlineData: {
                  mimeType: mimeType || 'image/jpeg',
                  data: imageBase64
                }
              }
            ]
          }
        ],
        generationConfig: {
          responseModalities: ['IMAGE', 'TEXT']
        }
      })
    });

    if (!apiRes.ok) {
      const errText = await apiRes.text();
      return new Response(
        JSON.stringify({ ok: false, error: 'Gemini API error: ' + errText.slice(0, 300) }),
        { status: apiRes.status, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const data = await apiRes.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const imgPart = parts.find((p) => p.inlineData && p.inlineData.data);

    if (!imgPart) {
      return new Response(
        JSON.stringify({ ok: false, error: 'No image returned by Gemini.' }),
        { status: 502, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        ok: true,
        model,
        mimeType: imgPart.inlineData.mimeType || 'image/png',
        imageBase64: imgPart.inlineData.data
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (e) {
    return new Response(
      JSON.stringify({ ok: false, error: e.message || 'Server error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
