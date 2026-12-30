export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    const body = await request.json();
    const { event, order, ownerPhone, ownerEmail } = body || {};
    if (!order || !order.ref) {
      return new Response(JSON.stringify({ ok: false }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    const isNew = event === 'NEW_ORDER';
    const subject = isNew ? `PassPhoto.co.uk Order (${order.ref})` : `PassPhoto.co.uk Update (${order.ref}): ${order.status}`;
    const customerText = isNew
      ? `Hi ${order.name}, your order (${order.ref}) for £${order.price} via ${order.rmService} is received.`
      : `Hi ${order.name}, your order (${order.ref}) status is now: ${order.status}.`;
    const ownerText = isNew
      ? `NEW ORDER ${order.ref}: ${order.name} (${order.post}) - £${order.price}.`
      : `UPDATED ${order.ref} -> ${order.status}.`;

    const tasks = [];
    if (env.RESEND_API_KEY) {
      const fromAddr = env.FROM_EMAIL || 'orders@passphoto.co.uk';
      if (order.email) {
        tasks.push(fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: fromAddr, to: [order.email], subject, text: customerText })
        }));
      }
      const targetOwnerEmail = env.OWNER_EMAIL || ownerEmail;
      if (targetOwnerEmail) {
        tasks.push(fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: fromAddr, to: [targetOwnerEmail], subject: `[Owner] ${subject}`, text: ownerText })
        }));
      }
    }

    if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM_NUMBER) {
      const auth = 'Basic ' + btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`);
      const url = `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`;
      const fmt = (n) => {
        const d = String(n || '').replace(/\D/g, '');
        if (d.startsWith('07')) return '+44' + d.slice(1);
        if (d.startsWith('44')) return '+' + d;
        return '+' + d;
      };
      if (order.phone) {
        tasks.push(fetch(url, {
          method: 'POST',
          headers: { 'Authorization': auth, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ To: fmt(order.phone), From: env.TWILIO_FROM_NUMBER, Body: customerText }).toString()
        }));
      }
      const targetOwnerPhone = env.OWNER_PHONE || ownerPhone;
      if (targetOwnerPhone) {
        tasks.push(fetch(url, {
          method: 'POST',
          headers: { 'Authorization': auth, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ To: fmt(targetOwnerPhone), From: env.TWILIO_FROM_NUMBER, Body: ownerText }).toString()
        }));
      }
    }

    await Promise.allSettled(tasks);
    return new Response(JSON.stringify({ ok: true, mode: tasks.length > 0 ? 'live' : 'queued' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
}
