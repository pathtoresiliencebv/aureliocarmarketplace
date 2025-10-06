"use server";

import { GoogleGenerativeAI } from "@google/generative-ai";
import { db } from "@/lib/prisma";
import aj from "@/lib/arcjet";
import { request } from "@arcjet/next";

// Function to serialize car data
function serializeCarData(car) {
  return {
    ...car,
    price: car.price ? parseFloat(car.price.toString()) : 0,
    createdAt: car.createdAt?.toISOString(),
    updatedAt: car.updatedAt?.toISOString(),
  };
}

/**
 * Get featured cars for the homepage
 */
export async function getFeaturedCars(limit = 3) {
  try {
    // Check if database is available
    if (!process.env.DATABASE_URL) {
      // Return mock data for build
      return [
        {
          id: "mock-1",
          make: "BMW",
          model: "X5",
          year: 2023,
          price: 45000,
          mileage: 15000,
          color: "Black",
          fuelType: "Petrol",
          transmission: "Automatic",
          bodyType: "SUV",
          seats: 5,
          description: "Luxury SUV with premium features",
          status: "AVAILABLE",
          featured: true,
          images: ["/1.png"],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: "mock-2",
          make: "Honda",
          model: "Civic",
          year: 2022,
          price: 25000,
          mileage: 20000,
          color: "White",
          fuelType: "Petrol",
          transmission: "Manual",
          bodyType: "Sedan",
          seats: 5,
          description: "Reliable and fuel-efficient sedan",
          status: "AVAILABLE",
          featured: true,
          images: ["/2.webp"],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: "mock-3",
          make: "Ford",
          model: "Mustang",
          year: 2021,
          price: 35000,
          mileage: 18000,
          color: "Red",
          fuelType: "Petrol",
          transmission: "Manual",
          bodyType: "Coupe",
          seats: 4,
          description: "Classic American muscle car",
          status: "AVAILABLE",
          featured: true,
          images: ["/3.jpg"],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ];
    }

    const cars = await db.car.findMany({
      where: {
        featured: true,
        status: "AVAILABLE",
      },
      take: limit,
      orderBy: { createdAt: "desc" },
    });

    return cars.map(serializeCarData);
  } catch (error) {
    console.error("Database error, using mock data:", error.message);
    // Return mock data if database fails
    return [
      {
        id: "mock-1",
        make: "BMW",
        model: "X5",
        year: 2023,
        price: 45000,
        mileage: 15000,
        color: "Black",
        fuelType: "Petrol",
        transmission: "Automatic",
        bodyType: "SUV",
        seats: 5,
        description: "Luxury SUV with premium features",
        status: "AVAILABLE",
        featured: true,
        images: ["/1.png"],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];
  }
}

// Function to convert File to base64
async function fileToBase64(file) {
  const bytes = await file.arrayBuffer();
  const buffer = Buffer.from(bytes);
  return buffer.toString("base64");
}

/**
 * Process car image with Gemini AI
 */
export async function processImageSearch(file) {
  try {
    // Get request data for ArcJet
    const req = await request();

    // Check rate limit
    const decision = await aj.protect(req, {
      requested: 1, // Specify how many tokens to consume
    });

    if (decision.isDenied()) {
      if (decision.reason.isRateLimit()) {
        const { remaining, reset } = decision.reason;
        console.error({
          code: "RATE_LIMIT_EXCEEDED",
          details: {
            remaining,
            resetInSeconds: reset,
          },
        });

        throw new Error("Too many requests. Please try again later.");
      }

      throw new Error("Request blocked");
    }

    // Check if API key is available
    if (!process.env.GEMINI_API_KEY) {
      throw new Error("Gemini API key is not configured");
    }

    // Initialize Gemini API
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    // Convert image file to base64
    const base64Image = await fileToBase64(file);

    // Create image part for the model
    const imagePart = {
      inlineData: {
        data: base64Image,
        mimeType: file.type,
      },
    };

    // Define the prompt for car search extraction
    const prompt = `
      Analyze this car image and extract the following information for a search query:
      1. Make (manufacturer)
      2. Body type (SUV, Sedan, Hatchback, etc.)
      3. Color

      Format your response as a clean JSON object with these fields:
      {
        "make": "",
        "bodyType": "",
        "color": "",
        "confidence": 0.0
      }

      For confidence, provide a value between 0 and 1 representing how confident you are in your overall identification.
      Only respond with the JSON object, nothing else.
    `;

    // Get response from Gemini
    const result = await model.generateContent([imagePart, prompt]);
    const response = await result.response;
    const text = response.text();
    const cleanedText = text.replace(/```(?:json)?\n?/g, "").trim();

    // Parse the JSON response
    try {
      const carDetails = JSON.parse(cleanedText);

      // Return success response with data
      return {
        success: true,
        data: carDetails,
      };
    } catch (parseError) {
      console.error("Failed to parse AI response:", parseError);
      console.log("Raw response:", text);
      return {
        success: false,
        error: "Failed to parse AI response",
      };
    }
  } catch (error) {
    throw new Error("AI Search error:" + error.message);
  }
}
