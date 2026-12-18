import type { ImagePixels } from './imagePixels.js';

async function readPixels(bytes: ArrayBuffer): Promise<ImagePixels> {
	const image = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), {
		premultiplyAlpha: 'none',
		colorSpaceConversion: 'none',
	});

	try {
		const { width, height } = image;
		if (!width || !height || width * height * 4 > 512 * 1024 * 1024) throw new Error('Split image dimensions exceed decoder limits');

		const canvas = new OffscreenCanvas(width, height);
		const context = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
		if (!context) throw new Error('Split image pixel decoder unavailable');

		context.drawImage(image, 0, 0);
		const rgba = context.getImageData(0, 0, width, height).data;
		canvas.width = canvas.height = 1;
		return { width, height, data: new Uint8Array(rgba.buffer) };
	} finally {
		image.close();
	}
}

export async function decodeOpaqueImages(rgb: ArrayBuffer, alpha?: ArrayBuffer): Promise<ImagePixels> {
	if (!alpha) return readPixels(rgb);

	const [image, mask] = await Promise.all([readPixels(rgb), readPixels(alpha)]);
	if (mask.width !== image.width || mask.height !== image.height) throw new Error('Split alpha dimensions differ');

	for (let i = 0; i < image.data.length; i += 4) image.data[i + 3] = mask.data[i]!;
	return image;
}
