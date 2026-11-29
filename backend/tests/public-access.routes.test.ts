import { afterEach, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { EmailService } from "../src/shared/email/email.service.js";

afterEach(() => vi.restoreAllMocks());

it("accepts a valid access request only when email delivery is accepted", async () => {
  const send = vi.spyOn(EmailService.prototype, "send").mockResolvedValue({ delivered: true, preview: false, messageId: "test", error: null });
  const body = { name: "Test Owner", email: "owner@example.com", organization: "Test Company", phone: "+91 98765 43210", message: "We need help setting up a workspace.", website: "" };
  const response = await request(app).post("/api/v1/public/request-access").send(body);
  expect(response.status).toBe(202);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: "sathsupport@sathos.in", subject: "SATHOS access request" }));
  expect(send.mock.calls[0]?.[0]?.text).toContain("Phone number: +91 98765 43210");
  send.mockResolvedValue({ delivered: false, preview: false, messageId: null, error: "Unavailable" });
  const failed = await request(app).post("/api/v1/public/request-access").send(body);
  expect(failed.status).toBe(503);
});

it("keeps the contact number optional and rejects malformed values", async () => {
  vi.spyOn(EmailService.prototype, "send").mockResolvedValue({ delivered: true, preview: false, messageId: "test", error: null });
  const body = { name: "Test Owner", email: "owner@example.com", organization: "Test Company", message: "We need help setting up a workspace.", website: "" };
  const withoutPhone = await request(app).post("/api/v1/public/request-access").send(body);
  expect(withoutPhone.status).toBe(202);
  const invalidPhone = await request(app).post("/api/v1/public/request-access").send({ ...body, phone: "call me maybe" });
  expect(invalidPhone.status).toBe(400);
});
