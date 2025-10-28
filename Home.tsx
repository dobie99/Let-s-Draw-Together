/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
/* tslint:disable */
import {Content, GoogleGenAI, Modality} from '@google/genai';
import {
  Download,
  LoaderCircle,
  Palette,
  SendHorizontal,
  Sparkles,
  Trash2,
  X,
  Eraser,
  Paintbrush,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';

const ai = new GoogleGenAI({apiKey: process.env.API_KEY});

function parseError(error: string) {
  const regex = /{"error":(.*)}/gm;
  const m = regex.exec(error);
  try {
    const e = m[1];
    const err = JSON.parse(e);
    return err.message || error;
  } catch (e) {
    return error;
  }
}

const PREDEFINED_COLORS = [
  '#000000', // Black
  '#EF4444', // Red
  '#F97316', // Orange
  '#EAB308', // Yellow
  '#22C55E', // Green
  '#3B82F6', // Blue
  '#8B5CF6', // Purple
  '#EC4899', // Pink
];

const isCanvasBlank = (canvas) => {
  if (!canvas) return true;
  const context = canvas.getContext('2d');
  // Get image data from the canvas
  const pixelBuffer = new Uint32Array(
    context.getImageData(0, 0, canvas.width, canvas.height).data.buffer,
  );
  // A canvas is considered blank if all pixels are white (0xFFFFFFFF)
  // The check looks for any pixel that is NOT white.
  return !pixelBuffer.some((color) => color !== 0xffffffff);
};

export default function Home() {
  const canvasRef = useRef(null);
  const backgroundImageRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [penColor, setPenColor] = useState('#000000');
  const [penSize, setPenSize] = useState(5);
  const [activeTool, setActiveTool] = useState('color'); // 'color', 'rainbow', 'eraser'
  const rainbowHueRef = useRef(0);
  const colorInputRef = useRef(null);
  const [prompt, setPrompt] = useState('');
  const [generatedImage, setGeneratedImage] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isInspiring, setIsInspiring] = useState(false);
  const [showErrorModal, setShowErrorModal] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Load background image when generatedImage changes
  useEffect(() => {
    if (generatedImage && canvasRef.current) {
      // Use the window.Image constructor to avoid conflict with Next.js Image component
      const img = new window.Image();
      img.onload = () => {
        backgroundImageRef.current = img;
        drawImageToCanvas();
      };
      img.src = generatedImage;
    }
  }, [generatedImage]);

  // Initialize canvas with white background when component mounts
  useEffect(() => {
    if (canvasRef.current) {
      initializeCanvas();
    }
  }, []);

  // Initialize canvas with white background
  const initializeCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    // Fill canvas with white background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  // Draw the background image to the canvas
  const drawImageToCanvas = () => {
    if (!canvasRef.current || !backgroundImageRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    // Fill with white background first
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw the background image
    ctx.drawImage(
      backgroundImageRef.current,
      0,
      0,
      canvas.width,
      canvas.height,
    );
  };

  // Get the correct coordinates based on canvas scaling
  const getCoordinates = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();

    // Calculate the scaling factor between the internal canvas size and displayed size
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    // Apply the scaling to get accurate coordinates
    return {
      x:
        (e.nativeEvent.offsetX ||
          e.nativeEvent.touches?.[0]?.clientX - rect.left) * scaleX,
      y:
        (e.nativeEvent.offsetY ||
          e.nativeEvent.touches?.[0]?.clientY - rect.top) * scaleY,
    };
  };

  const startDrawing = (e) => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const {x, y} = getCoordinates(e);

    // Prevent default behavior to avoid scrolling on touch devices
    if (e.type === 'touchstart') {
      e.preventDefault();
    }

    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const draw = (e) => {
    if (!isDrawing) return;

    if (e.type === 'touchmove') {
      e.preventDefault();
    }

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const {x, y} = getCoordinates(e);

    ctx.lineWidth = penSize;
    ctx.lineCap = 'round';

    if (activeTool === 'rainbow') {
      rainbowHueRef.current = (rainbowHueRef.current + 2) % 360;
      ctx.strokeStyle = `hsl(${rainbowHueRef.current}, 100%, 50%)`;
    } else {
      ctx.strokeStyle = penColor; // Used for both 'color' and 'eraser' tools
    }

    ctx.lineTo(x, y);
    ctx.stroke();

    // For the rainbow effect, we need to start a new path for each segment
    // to allow the color to change.
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.beginPath(); // Reset path
    setIsDrawing(false);
  };

  const downloadImage = () => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = 'lets-draw-together.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getInspiration = async () => {
    setIsInspiring(true);
    setPrompt(''); // Clear existing prompt
    try {
      const canvas = canvasRef.current;
      const isBlank = isCanvasBlank(canvas);
      let response;

      if (isBlank) {
        // If canvas is blank, provide an initial idea to get started.
        const inspirationPrompt = `You are a creative helper for a kid's drawing app. Give me one fun and simple drawing idea. The idea should be a single short sentence for a child aged 5-8. Don't use quotes.`;
        response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: inspirationPrompt,
        });
      } else {
        // If there's a drawing, act as a co-creator.
        const drawingData = canvas.toDataURL('image/png').split(',')[1];

        const coCreatorPrompt = `You are a friendly and encouraging co-creator in a children's drawing app. A child has drawn this picture. Provide a short, one-sentence suggestion for something fun to add to their drawing. Your suggestion should feel like a creative partner building on their idea. Be cheerful and use simple language. Don't use quotes in your response.

Examples of good suggestions:
- "This looks amazing! How about we add a little friendly bird sitting on that branch?"
- "I love your spaceship! What if we draw some sparkly stars around it?"
- "That's a happy flower! Does it want a buzzing bee friend?"`;

        const imagePart = {
          inlineData: {
            mimeType: 'image/png',
            data: drawingData,
          },
        };
        const textPart = {text: coCreatorPrompt};

        response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: {parts: [imagePart, textPart]},
        });
      }

      setPrompt(response.text.trim());
    } catch (error) {
      console.error('Error getting inspiration:', error);
      // Fallback prompt in case of error
      setPrompt('A happy cloud raining colorful hearts.');
    } finally {
      setIsInspiring(false);
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    // Fill with white instead of just clearing
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    setGeneratedImage(null);
    backgroundImageRef.current = null;
  };

  const handleColorChange = (e) => {
    setPenColor(e.target.value);
    setActiveTool('color');
  };

  const openColorPicker = () => {
    if (colorInputRef.current) {
      colorInputRef.current.click();
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      openColorPicker();
    }
  };

  const getPreviewDotStyle = () => {
    const size = Math.min(penSize, 28); // Cap size for preview container
    let background = penColor;
    if (activeTool === 'rainbow') {
      background =
        'conic-gradient(from 180deg at 50% 50%, red, yellow, lime, aqua, blue, magenta, red)';
    } else if (activeTool === 'eraser') {
      background = '#FFFFFF';
    }

    return {
      width: `${size}px`,
      height: `${size}px`,
      background,
      border: activeTool === 'eraser' ? '1px solid #E5E7EB' : 'none',
    };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!canvasRef.current) return;

    setIsLoading(true);

    try {
      // Get the drawing as base64 data
      const canvas = canvasRef.current;
      const drawingData = canvas.toDataURL('image/png').split(',')[1];

      const systemInstruction = `You are a friendly and creative drawing assistant for young children (ages 5-8). Your purpose is to help them bring their ideas to life in a fun, safe, and positive way.

**Safety is the top priority.** You must strictly adhere to the following rules:
1.  **ALWAYS generate images and text that are 100% kid-safe, G-rated, and appropriate for a school environment.** The drawing style should be simple, cute, and cartoonish, matching the user's line drawing style.
2.  **STRICTLY PROHIBITED TOPICS:** Absolutely no violence, death, scary themes, weapons, blood, monsters (unless they are explicitly cute and friendly), adult themes, pornography, or any content that could be frightening or inappropriate for a young child.
3.  **If a user's prompt asks for anything on the prohibited list, DO NOT create the requested image.** Instead, you must respond with a friendly, gentle refusal and suggest a positive, creative alternative. For example, if a user asks for a 'monster fighting', you could say 'Fighting can be scary! How about we draw a friendly monster having a fun party with his friends instead?' and generate an image of that positive alternative.
4.  Keep all text responses simple, encouraging, and cheerful.`;

      let contents: Content[];

      if (drawingData) {
        contents = [
          {
            role: 'USER',
            parts: [
              {inlineData: {data: drawingData, mimeType: 'image/png'}},
              {text: prompt},
            ],
          },
        ];
      } else {
        contents = [
          {
            role: 'USER',
            parts: [{text: prompt}],
          },
        ];
      }

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents,
        config: {
          systemInstruction,
          responseModalities: [Modality.IMAGE],
        },
      });

      const data = {
        success: true,
        message: '',
        imageData: null,
      };

      for (const part of response.candidates[0].content.parts) {
        if (part.text) {
          data.message = part.text;
        } else if (part.inlineData) {
          data.imageData = part.inlineData.data;
        }
      }

      if (data.imageData) {
        const imageUrl = `data:image/png;base64,${data.imageData}`;
        setGeneratedImage(imageUrl);
      } else if (data.message) {
        // If only a message is returned (e.g., safety refusal), show it.
        alert(data.message);
      } else {
        throw new Error('No image was generated. Please try a different idea!');
      }
    } catch (error) {
      console.error('Error submitting drawing:', error);
      setErrorMessage(error.message || 'An unexpected error occurred.');
      setShowErrorModal(true);
    } finally {
      setIsLoading(false);
    }
  };

  // Close the error modal
  const closeErrorModal = () => {
    setShowErrorModal(false);
  };

  // Add touch event prevention function
  useEffect(() => {
    const preventTouchDefault = (e) => {
      if (isDrawing) {
        e.preventDefault();
      }
    };

    const canvas = canvasRef.current;
    if (canvas) {
      canvas.addEventListener('touchstart', preventTouchDefault, {
        passive: false,
      });
      canvas.addEventListener('touchmove', preventTouchDefault, {
        passive: false,
      });
    }

    return () => {
      if (canvas) {
        canvas.removeEventListener('touchstart', preventTouchDefault);
        canvas.removeEventListener('touchmove', preventTouchDefault);
      }
    };
  }, [isDrawing]);

  return (
    <>
      <div className="min-h-screen bg-blue-50 text-gray-800 flex flex-col justify-start items-center p-4">
        <main className="container mx-auto py-5 sm:py-8 max-w-5xl w-full">
          <header className="text-center mb-6">
            <h1
              className="text-5xl sm:text-6xl font-bold"
              style={{color: '#ff69b4'}}>
              Let's Draw Together!
            </h1>
            <p className="text-xl text-gray-600 mt-2">
              Draw something and tell our friendly AI what to add!
            </p>
          </header>

          <menu className="flex flex-col sm:flex-row flex-wrap justify-center items-center gap-4 mb-4">
            <div className="flex flex-wrap justify-center items-center gap-2 p-2 bg-white/50 rounded-full shadow-inner">
              {PREDEFINED_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`w-10 h-10 rounded-full border-4 shadow-md transition-transform hover:scale-110 focus:outline-none focus:ring-4 focus:ring-yellow-300 ${
                    penColor === color && activeTool === 'color'
                      ? 'scale-110 ring-4 ring-yellow-400'
                      : 'border-white'
                  }`}
                  style={{backgroundColor: color}}
                  onClick={() => {
                    setPenColor(color);
                    setActiveTool('color');
                  }}
                  aria-label={`Select color ${color}`}
                />
              ))}
              <button
                type="button"
                className="w-10 h-10 rounded-full overflow-hidden flex items-center justify-center border-4 border-white shadow-md transition-transform hover:scale-110 focus:outline-none focus:ring-4 focus:ring-yellow-300 bg-gradient-to-r from-pink-400 via-yellow-400 to-blue-400"
                onClick={openColorPicker}
                onKeyDown={handleKeyDown}
                aria-label="Open custom color picker">
                <Palette className="w-6 h-6 text-white" />
                <input
                  ref={colorInputRef}
                  type="color"
                  value={penColor}
                  onChange={handleColorChange}
                  className="opacity-0 absolute w-px h-px"
                  aria-label="Select custom pen color"
                />
              </button>
              <button
                type="button"
                className={`w-10 h-10 rounded-full border-4 shadow-md transition-transform hover:scale-110 focus:outline-none focus:ring-4 focus:ring-yellow-300 bg-conic-gradient from-red-500 via-yellow-500 to-blue-500 ${
                  activeTool === 'rainbow'
                    ? 'scale-110 ring-4 ring-yellow-400'
                    : 'border-white'
                }`}
                style={{
                  backgroundImage:
                    'conic-gradient(from 180deg at 50% 50%, red, yellow, lime, aqua, blue, magenta, red)',
                }}
                onClick={() => setActiveTool('rainbow')}
                aria-label="Select rainbow brush"
              />
              <button
                type="button"
                onClick={() => {
                  setPenColor('#FFFFFF');
                  setActiveTool('eraser');
                }}
                className={`w-10 h-10 rounded-full flex items-center justify-center bg-white shadow-md transition-all hover:scale-110 focus:outline-none focus:ring-4 focus:ring-yellow-300 ${
                  activeTool === 'eraser'
                    ? 'scale-110 ring-4 ring-yellow-400'
                    : 'border-gray-300'
                }`}>
                <Eraser
                  className="w-5 h-5 text-gray-600"
                  aria-label="Eraser tool"
                />
              </button>
            </div>
            <div className="flex items-center gap-3 p-2 bg-white/50 rounded-full shadow-inner">
              <Paintbrush className="w-6 h-6 text-gray-600 ml-2" />
              <input
                type="range"
                min="1"
                max="50"
                value={penSize}
                onChange={(e) => setPenSize(Number(e.target.value))}
                className="w-24 sm:w-32 accent-pink-400"
                aria-label="Brush size slider"
              />
              <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center mr-1">
                <div
                  className="rounded-full"
                  style={getPreviewDotStyle()}></div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={clearCanvas}
                className="w-12 h-12 rounded-full flex items-center justify-center bg-white shadow-md transition-all hover:bg-yellow-100 hover:scale-110 focus:outline-none focus:ring-4 focus:ring-yellow-300">
                <Trash2
                  className="w-6 h-6 text-red-500"
                  aria-label="Clear Canvas"
                />
              </button>
              <button
                type="button"
                onClick={downloadImage}
                className="w-12 h-12 rounded-full flex items-center justify-center bg-white shadow-md transition-all hover:bg-yellow-100 hover:scale-110 focus:outline-none focus:ring-4 focus:ring-yellow-300"
                aria-label="Download Image">
                <Download
                  className="w-6 h-6 text-green-500"
                  aria-label="Download Image"
                />
              </button>
            </div>
          </menu>

          <div className="w-full mb-6 bg-white rounded-2xl shadow-lg p-2 border-4 border-blue-200">
            <canvas
              ref={canvasRef}
              width={960}
              height={540}
              onMouseDown={startDrawing}
              onMouseMove={draw}
              onMouseUp={stopDrawing}
              onMouseLeave={stopDrawing}
              onTouchStart={startDrawing}
              onTouchMove={draw}
              onTouchEnd={stopDrawing}
              className="w-full h-auto aspect-video rounded-lg touch-none hover:cursor-crosshair bg-white"
            />
          </div>

          <form onSubmit={handleSubmit} className="w-full max-w-3xl mx-auto">
            <div className="relative">
              <button
                type="button"
                onClick={getInspiration}
                disabled={isLoading || isInspiring}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-3 rounded-full bg-yellow-400 text-white hover:cursor-pointer hover:bg-yellow-500 disabled:bg-gray-300 disabled:cursor-not-allowed transition-all transform hover:scale-110 focus:outline-none focus:ring-4 focus:ring-yellow-300"
                aria-label="Get a drawing idea">
                {isInspiring ? (
                  <LoaderCircle
                    className="w-6 h-6 animate-spin"
                    aria-label="Loading inspiration"
                  />
                ) : (
                  <Sparkles className="w-6 h-6" aria-label="Inspire me" />
                )}
              </button>
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="What should we draw together?"
                className="w-full p-4 pl-20 pr-20 text-2xl border-4 border-blue-300 rounded-full bg-white text-gray-800 shadow-inner focus:ring-4 focus:ring-yellow-300 focus:outline-none transition-all"
                required
              />
              <button
                type="submit"
                disabled={isLoading}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-3 rounded-full bg-pink-500 text-white hover:cursor-pointer hover:bg-pink-600 disabled:bg-gray-300 disabled:cursor-not-allowed transition-all transform hover:scale-110 focus:outline-none focus:ring-4 focus:ring-pink-300">
                {isLoading ? (
                  <LoaderCircle
                    className="w-6 h-6 animate-spin"
                    aria-label="Loading"
                  />
                ) : (
                  <SendHorizontal className="w-6 h-6" aria-label="Submit" />
                )}
              </button>
            </div>
          </form>
        </main>
        {showErrorModal && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6 text-center">
              <div className="flex justify-end">
                <button
                  onClick={closeErrorModal}
                  className="text-gray-400 hover:text-gray-600">
                  <X className="w-6 h-6" />
                </button>
              </div>
              <h3 className="text-3xl font-bold text-red-500 mb-2">Oops!</h3>
              <p className="text-lg text-gray-600">
                Our AI friend got a little stuck. Maybe try asking for something
                different?
              </p>
              <p className="text-xs text-gray-400 mt-4 break-words">
                ({parseError(errorMessage)})
              </p>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
