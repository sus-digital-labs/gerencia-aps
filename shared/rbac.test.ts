import { describe, expect, it } from "vitest";
import {
  ALL_RBAC_PERMISSION_KEYS,
  DEFAULT_RBAC_MATRIX,
  RBAC_PROFILES,
  inferRbacProfileId,
  isValidPermissionKey,
} from "./rbac";
import { apiRequirement } from "./rbac-access";

describe("RBAC catalog", () => {
  it("defines 16 profiles with valid permission keys", () => {
    expect(RBAC_PROFILES).toHaveLength(16);
    for (const profile of RBAC_PROFILES) {
      const keys = DEFAULT_RBAC_MATRIX[profile.id];
      expect(Array.isArray(keys)).toBe(true);
      expect(new Set(keys).size).toBe(keys.length);
      for (const key of keys) {
        expect(isValidPermissionKey(key)).toBe(true);
      }
    }
    expect(DEFAULT_RBAC_MATRIX.admin_esus_pec.length).toBe(ALL_RBAC_PERMISSION_KEYS.length);
  });

  it("infers standard SUS professions accurately", () => {
    expect(inferRbacProfileId("Enfermeira")).toBe("enfermeiro");
    expect(inferRbacProfileId("Cirurgião-dentista")).toBe("odontologo");
    expect(inferRbacProfileId("Médico da estratégia de saúde da família")).toBe("medico");
    expect(inferRbacProfileId("Agente comunitário de saúde")).toBe("acs");
    expect(inferRbacProfileId("Recepcionista")).toBe("recepcionista");
  });

  it("maps protected API paths to RBAC permission keys", () => {
    expect(apiRequirement("/local/acs/timeline")).toEqual([["page:eventos-visita"]]);
    expect(apiRequirement("/local/saude-bucal/ceo")).toEqual([["page:ceo"]]);
    expect(apiRequirement("/local/feedback-admin/audit")).toEqual([["admin:audit"]]);
    expect(apiRequirement("/local/profile")).toBeNull();
  });
});
