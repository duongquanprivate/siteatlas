import { NextResponse, type NextRequest } from "next/server";
import { publicOrigin } from "../../../lib/origin";
import { CORS, authServerMetadata } from "../../../lib/oauth";

export const GET = (req: NextRequest) => NextResponse.json(authServerMetadata(publicOrigin(req)), { headers: CORS });
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: CORS });
