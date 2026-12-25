// File: app/profile/actions.ts

"use server";

import { auth, signOut } from "@/lib/auth";
import { db } from "@/lib/db";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";

export type UpdateProfileResult = { success: true } | { success: false; error: string };

// Refusals the customer should read are returned, not thrown: Next.js hides the
// message of a thrown server action error in production builds.
function refuse(error: string): UpdateProfileResult {
  return { success: false, error };
}

export async function updateProfile(data: {
  name?: string;
  currentPassword?: string;
  newPassword?: string;
}): Promise<UpdateProfileResult> {
  const session = await auth();
  if (!session?.user) {
    return refuse("Your session has ended. Please sign in again.");
  }

  const user = await db.user.findUnique({
    where: { id: session.user.id },
  });

  if (!user) {
    return refuse("Your session has ended. Please sign in again.");
  }

  const updateData: any = {};

  if (data.name) {
    updateData.name = data.name;
  }

  if (data.newPassword) {
    if (data.newPassword.length < 8) {
      return refuse("New password must be at least 8 characters");
    }

    if (!data.currentPassword) {
      return refuse("Current password is required to set a new password");
    }

    if (!user.password) {
      return refuse("This account signs in with Google and has no password to change");
    }

    const isValid = await bcrypt.compare(data.currentPassword, user.password);
    if (!isValid) {
      return refuse("Invalid current password");
    }

    const hashedPassword = await bcrypt.hash(data.newPassword, 10);
    updateData.password = hashedPassword;
  }

  await db.user.update({
    where: { id: session.user.id },
    data: updateData,
  });

  revalidatePath("/profile");
  return { success: true };
}

export async function deleteAccount() {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Unauthorized");
  }

  try {
    await db.user.delete({
      where: { id: session.user.id },
    });
  } catch (error) {
    console.error("Failed to delete user:", error);
    throw new Error("Failed to delete account");
  }

  await signOut({ redirectTo: "/" });
}
