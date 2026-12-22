/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { LoginForm, oauthErrorMessage, sanitizeNextPath } from "./LoginForm";

const mockReplace = vi.fn();
const mockSocial = vi.fn();
const mockEmailSignIn = vi.fn();
const mockEmailSignUp = vi.fn();
let mockSearchParams = new URLSearchParams();
let mockSession: { user: { id: string; name: string } } | null = null;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => mockSearchParams,
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => ({ data: mockSession, isPending: false }),
    signIn: {
      social: (...args: unknown[]) => mockSocial(...args),
      email: (...args: unknown[]) => mockEmailSignIn(...args),
    },
    signUp: {
      email: (...args: unknown[]) => mockEmailSignUp(...args),
    },
  },
}));

beforeEach(() => {
  mockSearchParams = new URLSearchParams();
  mockSession = null;
  mockReplace.mockReset();
  mockSocial.mockReset();
  mockEmailSignIn.mockReset();
  mockEmailSignUp.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("LoginForm helpers", () => {
  test("sanitizes next path to prevent open redirects", () => {
    expect(sanitizeNextPath(null)).toBe("/");
    expect(sanitizeNextPath("/characters?page=2")).toBe("/characters?page=2");
    expect(sanitizeNextPath("https://evil.example.com")).toBe("/");
    expect(sanitizeNextPath("//evil.example.com")).toBe("/");
  });

  test("maps OAuth error codes to readable Portuguese messages", () => {
    expect(oauthErrorMessage(null)).toBeNull();
    expect(oauthErrorMessage("state_mismatch")).toMatch(/expirou|endereço/i);
    expect(oauthErrorMessage("account_not_linked")).toMatch(/e-mail e senha/i);
    expect(oauthErrorMessage("access_denied")).toMatch(/cancelado/i);
    expect(oauthErrorMessage("unknown_code")).toMatch(/Google/i);
  });
});

describe("LoginForm", () => {
  test("passes errorCallbackURL and keeps button disabled while redirecting to Google", async () => {
    mockSearchParams = new URLSearchParams("next=/characters");
    mockSocial.mockResolvedValue({ data: { url: "https://accounts.google.com/...", redirect: true }, error: null });

    render(<LoginForm />);
    const button = screen.getByRole("button", { name: "Continuar com Google" });
    fireEvent.click(button);

    await waitFor(() => {
      expect(mockSocial).toHaveBeenCalledWith({
        provider: "google",
        callbackURL: "/characters",
        errorCallbackURL: "/entrar?next=%2Fcharacters",
      });
    });

    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.textContent).toBe("Redirecionando...");
  });

  test("displays OAuth errors returned via query string", () => {
    mockSearchParams = new URLSearchParams("error=state_mismatch");
    render(<LoginForm />);
    expect(
      screen.getByText(/A autenticação com o Google expirou ou mudou de endereço/i),
    ).toBeTruthy();
  });

  test("re-enables button and shows message when Google sign-in returns an error", async () => {
    mockSocial.mockResolvedValue({ data: null, error: { message: "Falha temporária" } });
    render(<LoginForm />);
    const button = screen.getByRole("button", { name: "Continuar com Google" });
    fireEvent.click(button);

    await waitFor(() => {
      expect(screen.getByText("Falha temporária")).toBeTruthy();
    });
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });

  test("redirects away when user already has an active session", async () => {
    mockSearchParams = new URLSearchParams("next=/lobby");
    mockSession = { user: { id: "u1", name: "Mago" } };
    render(<LoginForm />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/lobby");
    });
  });
});
