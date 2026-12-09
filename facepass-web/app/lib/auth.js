import { jwtVerify } from "jose";

export async function verifyToken(token) {
  if (!token) {
    return null;
  }

  try {
    const secret = new TextEncoder().encode(process.env.JWT_SECRET_KEY);
    const { payload } = await jwtVerify(token, secret);

    return payload;

  } catch (error) {
    console.error("Token verification failed:", error.message);
    return null;
  }
}
