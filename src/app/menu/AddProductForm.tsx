
"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

type Category = {
  id: string;
  name: string;
};

type AddProductFormProps = {
  restaurantId: string;
  categories: Category[];
};

async function compressImage(file: File): Promise<File> {
  const image = new Image();
  const objectUrl = URL.createObjectURL(file);

  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () =>
        reject(new Error("Bild konnte nicht geladen werden."));
      image.src = objectUrl;
    });

    const maxSize = 600;
    const maxBytes = 100 * 1024;

    const scale = Math.min(
      1,
      maxSize / Math.max(image.naturalWidth, image.naturalHeight)
    );

    const canvas = document.createElement("canvas");

    canvas.width = Math.max(
      1,
      Math.round(image.naturalWidth * scale)
    );

    canvas.height = Math.max(
      1,
      Math.round(image.naturalHeight * scale)
    );

    const ctx = canvas.getContext("2d");

    if (!ctx) {
      throw new Error("Bildverarbeitung fehlgeschlagen.");
    }

    const createBlob = (quality: number) =>
      new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => {
            if (blob && blob.type === "image/webp") {
              resolve(blob);
            } else {
              reject(
                new Error("WebP-Konvertierung fehlgeschlagen.")
              );
            }
          },
          "image/webp",
          quality
        );
      });

    let quality = 0.85;

    ctx.drawImage(
      image,
      0,
      0,
      canvas.width,
      canvas.height
    );

    let blob = await createBlob(quality);

    while (blob.size > maxBytes && quality > 0.45) {
      quality -= 0.1;
      blob = await createBlob(quality);
    }

    while (
      blob.size > maxBytes &&
      Math.max(canvas.width, canvas.height) > 150
    ) {
      canvas.width = Math.max(
        1,
        Math.round(canvas.width * 0.8)
      );

      canvas.height = Math.max(
        1,
        Math.round(canvas.height * 0.8)
      );

      ctx.drawImage(
        image,
        0,
        0,
        canvas.width,
        canvas.height
      );

      blob = await createBlob(0.7);
    }

    if (blob.size > maxBytes) {
      throw new Error("Das Bild konnte nicht ausreichend komprimiert werden.");
    }

    return new File(
      [blob],
      `${crypto.randomUUID()}.webp`,
      { type: "image/webp" }
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function AddProductForm({
  restaurantId,
  categories,
}: AddProductFormProps) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleAddProduct = async () => {
    if (isLoading) return;

    if (!name.trim()) {
      alert("Bitte Produktname eingeben");
      return;
    }

    if (
      !price.trim() ||
      !Number.isFinite(Number(price)) ||
      Number(price) < 0
    ) {
      alert("Bitte gültigen Preis eingeben");
      return;
    }

    setIsLoading(true);

    try {
      const {
        data: restaurant,
        error: restaurantError,
      } = await supabase
        .from("restaurants")
        .select("plan")
        .eq("id", restaurantId)
        .single();

      if (restaurantError) {
        throw restaurantError;
      }

      const plan = restaurant?.plan || "free";

      const { count, error: countError } = await supabase
        .from("products")
        .select("*", { count: "exact", head: true })
        .eq("restaurant_id", restaurantId);

      if (countError) {
        throw countError;
      }

      const productCount = count || 0;

      if (plan === "free" && productCount >= 5) {
        alert(
          "Ihr Free-Plan erlaubt maximal 5 Produkte. Bitte upgraden Sie auf Basic oder Pro."
        );
        return;
      }

      if (plan === "basic" && productCount >= 50) {
        alert(
          "Ihr Basic-Plan erlaubt maximal 50 Produkte. Bitte upgraden Sie auf Pro."
        );
        return;
      }

      let imageUrl = "";
      let uploadedPath = "";

      if (imageFile) {
        const compressedFile = await compressImage(imageFile);

        const filePath =
          `${restaurantId}/${compressedFile.name}`;

        const { error: uploadError } = await supabase.storage
          .from("product-images")
          .upload(filePath, compressedFile, {
            contentType: "image/webp",
            cacheControl: "31536000",
            upsert: false,
          });

        if (uploadError) {
          throw uploadError;
        }

        uploadedPath = filePath;

        const { data } = supabase.storage
          .from("product-images")
          .getPublicUrl(filePath);

        imageUrl = data.publicUrl;
      }

      const { error } = await supabase
        .from("products")
        .insert({
          restaurant_id: restaurantId,
          category_id: categoryId || null,
          name: name.trim(),
          price: Number(price),
          description,
          image_url: imageUrl,
          is_available: true,
        });

      if (error) {
        if (uploadedPath) {
          await supabase.storage
            .from("product-images")
            .remove([uploadedPath]);
        }

        throw error;
      }

      setName("");
      setPrice("");
      setDescription("");
      setCategoryId("");
      setImageFile(null);

      window.location.reload();
    } catch (error) {
      const message =
        error &&
        typeof error === "object" &&
        "message" in error
          ? String(error.message)
          : "Ein Fehler ist aufgetreten.";

      alert(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="mb-6 space-y-3">
      <input
        type="text"
        placeholder="Produktname"
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="w-full border p-3 rounded-lg"
      />

      <input
        type="number"
        placeholder="Preis"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        className="w-full border p-3 rounded-lg"
      />

      <textarea
        placeholder="Produktbeschreibung"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        className="w-full border p-3 rounded-lg"
        rows={3}
      />

      <select
        value={categoryId}
        onChange={(e) => setCategoryId(e.target.value)}
        className="w-full border p-3 rounded-lg"
      >
        <option value="">Kategorie wählen</option>

        {categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </select>

      <input
        type="file"
        accept="image/*"
        onChange={(e) =>
          setImageFile(e.target.files?.[0] || null)
        }
        className="w-full border p-3 rounded-lg"
      />

      <p className="text-xs text-gray-500">
        Bilder werden automatisch optimiert und komprimiert.
      </p>

      <button
        onClick={handleAddProduct}
        disabled={isLoading}
        className="w-full bg-black text-white px-4 py-3 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isLoading
          ? "Produkt wird gespeichert..."
          : "Produkt hinzufügen"}
      </button>
    </div>
  );
}
