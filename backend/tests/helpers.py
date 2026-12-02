import io

PASSWORD = "Passw0rd!test"


def hdr(token):
    return {"Authorization": f"Bearer {token}"}


def make_team(client, name="Acme", email="admin@acme.io"):
    r = client.post(
        "/auth/register-team",
        json={"team_name": name, "name": "Admin One", "email": email, "password": PASSWORD},
    )
    assert r.status_code == 201, r.text
    d = r.json()
    return d["team"]["slug"], hdr(d["access_token"]), d


def add_staff(client, admin, email, role="agent", name="Agent"):
    r = client.post(
        "/team/members",
        headers=admin,
        json={"name": name, "email": email, "role": role, "password": PASSWORD},
    )
    assert r.status_code == 201, r.text
    return r.json()["id"], login(client, email)


def login(client, email):
    r = client.post("/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 200, r.text
    return hdr(r.json()["access_token"])


def make_customer(client, slug, email="cust@example.com", name="Casey Customer"):
    r = client.post(
        "/auth/register",
        json={"team_slug": slug, "name": name, "email": email, "password": PASSWORD},
    )
    assert r.status_code == 201, r.text
    return hdr(r.json()["access_token"]), r.json()["user"]["id"]


def new_ticket(
    client,
    cust,
    subject="Need a refund",
    description="I was charged and I would like a refund for my purchase please.",
    **kw,
):
    r = client.post(
        "/tickets", headers=cust, json={"subject": subject, "description": description, **kw}
    )
    assert r.status_code == 201, r.text
    return r.json()


def upload(client, headers, name, data: bytes, expect=201):
    r = client.post(
        "/knowledge/documents",
        headers=headers,
        files=[("files", (name, io.BytesIO(data), "application/octet-stream"))],
    )
    assert r.status_code == expect, r.text
    return r.json()


REFUND_DOC = (
    b"# Refund policy\n\nCustomers can request a refund within 3 days of purchase. Refunds are returned to the "
    b"original payment method within 2 to 3 business days after approval.\n\n# Duplicate charges\n\n"
    b"If a customer was charged twice for a subscription, support refunds the duplicate charge immediately."
)
RESET_DOC = (
    b"# Password reset\n\nTo reset a forgotten password, open the login page and choose Forgot password. "
    b"A reset link is emailed and stays valid for 10 minutes. Locked accounts unlock after 5 minutes."
)


def minimal_pdf(text: str) -> bytes:
    """Hand-built single-page PDF containing `text` (no external libs needed)."""
    content = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(content) + content + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out, offs = b"%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        offs.append(len(out))
        out += b"%d 0 obj\n" % i + o + b"\nendobj\n"
    x = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    for o in offs:
        out += b"%010d 00000 n \n" % o
    return out + b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % (len(objs) + 1, x)


def minimal_docx(paragraphs: list[str]) -> bytes:
    from docx import Document

    d = Document()
    for p in paragraphs:
        d.add_paragraph(p)
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()
