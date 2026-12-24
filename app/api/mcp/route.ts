import {
  handleMcpMethodNotAllowed,
  handleMcpPostRequest,
} from "@/lib/server/gm-copilot/mcp-handler";

export async function POST(request: Request) {
  return handleMcpPostRequest(request);
}

export async function GET() {
  return handleMcpMethodNotAllowed();
}

export async function DELETE() {
  return handleMcpMethodNotAllowed();
}
