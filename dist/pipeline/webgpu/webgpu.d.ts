type GPUFlagsConstant = number;
type GPUSize32 = number;
type GPUSize64 = number;
type GPUIndex32 = number;
type GPUIntegerCoordinate = number;
type GPUSignedOffset32 = number;
type GPUColor = readonly [number, number, number, number] | { r: number; g: number; b: number; a: number };
type GPUOrigin3D = readonly [number, number, number] | { x?: number; y?: number; z?: number };
type GPUOrigin2D = readonly [number, number] | { x?: number; y?: number };
type GPUExtent3D =
	| readonly [number, number?, number?]
	| { width: number; height?: number; depthOrArrayLayers?: number };

type GPUTextureFormat =
	| 'r8unorm'
	| 'r8snorm'
	| 'r8uint'
	| 'r8sint'
	| 'r16uint'
	| 'r16sint'
	| 'r16float'
	| 'rg8unorm'
	| 'rg8snorm'
	| 'rg8uint'
	| 'rg8sint'
	| 'r32uint'
	| 'r32sint'
	| 'r32float'
	| 'rg16uint'
	| 'rg16sint'
	| 'rg16float'
	| 'rgba8unorm'
	| 'rgba8unorm-srgb'
	| 'rgba8snorm'
	| 'rgba8uint'
	| 'rgba8sint'
	| 'bgra8unorm'
	| 'bgra8unorm-srgb'
	| 'rgb10a2unorm'
	| 'rg11b10ufloat'
	| 'rg32uint'
	| 'rg32sint'
	| 'rg32float'
	| 'rgba16uint'
	| 'rgba16sint'
	| 'rgba16float'
	| 'rgba32uint'
	| 'rgba32sint'
	| 'rgba32float'
	| 'depth16unorm'
	| 'depth24plus'
	| 'depth24plus-stencil8'
	| 'depth32float'
	| 'depth32float-stencil8'
	| 'bc1-rgba-unorm'
	| 'bc1-rgba-unorm-srgb'
	| 'bc2-rgba-unorm'
	| 'bc2-rgba-unorm-srgb'
	| 'bc3-rgba-unorm'
	| 'bc3-rgba-unorm-srgb'
	| 'bc4-r-unorm'
	| 'bc4-r-snorm'
	| 'bc5-rg-unorm'
	| 'bc5-rg-snorm'
	| 'bc6h-rgb-ufloat'
	| 'bc6h-rgb-float'
	| 'bc7-rgba-unorm'
	| 'bc7-rgba-unorm-srgb';

type GPUTextureDimension = '1d' | '2d' | '3d';
type GPUTextureViewDimension = '1d' | '2d' | '2d-array' | 'cube' | 'cube-array' | '3d';
type GPUTextureAspect = 'all' | 'stencil-only' | 'depth-only';
type GPUTextureSampleType = 'float' | 'unfilterable-float' | 'depth' | 'sint' | 'uint';
type GPUAddressMode = 'clamp-to-edge' | 'repeat' | 'mirror-repeat';
type GPUFilterMode = 'nearest' | 'linear';
type GPUMipmapFilterMode = 'nearest' | 'linear';
type GPUCompareFunction = 'never' | 'less' | 'equal' | 'less-equal' | 'greater' | 'not-equal' | 'greater-equal' | 'always';
type GPUVertexFormat =
	| 'uint8x2'
	| 'uint8x4'
	| 'sint8x2'
	| 'sint8x4'
	| 'unorm8x2'
	| 'unorm8x4'
	| 'snorm8x2'
	| 'snorm8x4'
	| 'uint16x2'
	| 'uint16x4'
	| 'sint16x2'
	| 'sint16x4'
	| 'unorm16x2'
	| 'unorm16x4'
	| 'snorm16x2'
	| 'snorm16x4'
	| 'float16x2'
	| 'float16x4'
	| 'float32'
	| 'float32x2'
	| 'float32x3'
	| 'float32x4'
	| 'uint32'
	| 'uint32x2'
	| 'uint32x3'
	| 'uint32x4'
	| 'sint32'
	| 'sint32x2'
	| 'sint32x3'
	| 'sint32x4';
type GPUVertexStepMode = 'vertex' | 'instance';
type GPUPrimitiveTopology = 'point-list' | 'line-list' | 'line-strip' | 'triangle-list' | 'triangle-strip';
type GPUIndexFormat = 'uint16' | 'uint32';
type GPUFrontFace = 'ccw' | 'cw';
type GPUCullMode = 'none' | 'front' | 'back';
type GPULoadOp = 'load' | 'clear';
type GPUStoreOp = 'store' | 'discard';
type GPUBlendFactor =
	| 'zero'
	| 'one'
	| 'src'
	| 'one-minus-src'
	| 'src-alpha'
	| 'one-minus-src-alpha'
	| 'dst'
	| 'one-minus-dst'
	| 'dst-alpha'
	| 'one-minus-dst-alpha'
	| 'src-alpha-saturated'
	| 'constant'
	| 'one-minus-constant';
type GPUBlendOperation = 'add' | 'subtract' | 'reverse-subtract' | 'min' | 'max';
type GPUBufferBindingType = 'uniform' | 'storage' | 'read-only-storage';
type GPUSamplerBindingType = 'filtering' | 'non-filtering' | 'comparison';
type GPUStorageTextureAccess = 'write-only' | 'read-only' | 'read-write';
type GPUCanvasAlphaMode = 'opaque' | 'premultiplied';
type GPUPowerPreference = 'low-power' | 'high-performance';
type GPUFeatureName =
	| 'depth-clip-control'
	| 'depth32float-stencil8'
	| 'texture-compression-bc'
	| 'texture-compression-etc2'
	| 'texture-compression-astc'
	| 'timestamp-query'
	| 'indirect-first-instance'
	| 'shader-f16'
	| 'rg11b10ufloat-renderable'
	| 'bgra8unorm-storage'
	| 'float32-filterable';
type GPUQueryType = 'occlusion' | 'timestamp';

interface GPUQuerySetDescriptor {
	label?: string;
	type: GPUQueryType;
	count: GPUSize32;
}

interface GPUQuerySet {
	readonly label: string;
	readonly type: GPUQueryType;
	readonly count: GPUSize32;
	destroy(): void;
}

interface GPURenderPassTimestampWrites {
	querySet: GPUQuerySet;
	beginningOfPassWriteIndex?: GPUSize32;
	endOfPassWriteIndex?: GPUSize32;
}

interface GPUComputePassTimestampWrites {
	querySet: GPUQuerySet;
	beginningOfPassWriteIndex?: GPUSize32;
	endOfPassWriteIndex?: GPUSize32;
}

interface GPUComputePassDescriptor {
	label?: string;
	timestampWrites?: GPUComputePassTimestampWrites;
}

interface GPURequestAdapterOptions {
	powerPreference?: GPUPowerPreference;
	forceFallbackAdapter?: boolean;
}

interface GPUDeviceDescriptor {
	label?: string;
	requiredFeatures?: Iterable<GPUFeatureName>;
	requiredLimits?: Record<string, number>;
}

interface GPUSupportedLimits {
	readonly maxTextureDimension1D: number;
	readonly maxTextureDimension2D: number;
	readonly maxTextureDimension3D: number;
	readonly maxTextureArrayLayers: number;
	readonly maxBindGroups: number;
	readonly maxBindingsPerBindGroup: number;
	readonly maxDynamicUniformBuffersPerPipelineLayout: number;
	readonly maxDynamicStorageBuffersPerPipelineLayout: number;
	readonly maxSampledTexturesPerShaderStage: number;
	readonly maxSamplersPerShaderStage: number;
	readonly maxStorageBuffersPerShaderStage: number;
	readonly maxStorageTexturesPerShaderStage: number;
	readonly maxUniformBuffersPerShaderStage: number;
	readonly maxUniformBufferBindingSize: number;
	readonly maxStorageBufferBindingSize: number;
	readonly minUniformBufferOffsetAlignment: number;
	readonly minStorageBufferOffsetAlignment: number;
	readonly maxVertexBuffers: number;
	readonly maxBufferSize: number;
	readonly maxVertexAttributes: number;
	readonly maxVertexBufferArrayStride: number;
	readonly maxColorAttachments: number;
	readonly maxColorAttachmentBytesPerSample: number;
	readonly maxComputeWorkgroupStorageSize: number;
	readonly maxComputeInvocationsPerWorkgroup: number;
	readonly maxComputeWorkgroupSizeX: number;
	readonly maxComputeWorkgroupSizeY: number;
	readonly maxComputeWorkgroupSizeZ: number;
	readonly maxComputeWorkgroupsPerDimension: number;
}

interface GPUDeviceLostInfo {
	readonly reason?: 'unknown' | 'destroyed';
	readonly message: string;
}

interface GPUError {
	readonly message: string;
}

interface GPUUncapturedErrorEvent extends Event {
	readonly error: GPUError;
}

interface GPU {
	requestAdapter(options?: GPURequestAdapterOptions): Promise<GPUAdapter | null>;
	getPreferredCanvasFormat(): GPUTextureFormat;
}

interface GPUAdapter {
	readonly features: ReadonlySet<string>;
	readonly limits: GPUSupportedLimits;
	readonly isFallbackAdapter?: boolean;
	requestDevice(descriptor?: GPUDeviceDescriptor): Promise<GPUDevice>;
}

interface GPUDevice {
	readonly label: string;
	readonly features: ReadonlySet<string>;
	readonly limits: GPUSupportedLimits;
	readonly queue: GPUQueue;
	readonly lost: Promise<GPUDeviceLostInfo>;
	destroy(): void;
	createBuffer(descriptor: GPUBufferDescriptor): GPUBuffer;
	createTexture(descriptor: GPUTextureDescriptor): GPUTexture;
	createSampler(descriptor?: GPUSamplerDescriptor): GPUSampler;
	createBindGroupLayout(descriptor: GPUBindGroupLayoutDescriptor): GPUBindGroupLayout;
	createPipelineLayout(descriptor: GPUPipelineLayoutDescriptor): GPUPipelineLayout;
	createBindGroup(descriptor: GPUBindGroupDescriptor): GPUBindGroup;
	createShaderModule(descriptor: GPUShaderModuleDescriptor): GPUShaderModule;
	createComputePipeline(descriptor: GPUComputePipelineDescriptor): GPUComputePipeline;
	createComputePipelineAsync(descriptor: GPUComputePipelineDescriptor): Promise<GPUComputePipeline>;
	createRenderPipeline(descriptor: GPURenderPipelineDescriptor): GPURenderPipeline;
	createRenderPipelineAsync(descriptor: GPURenderPipelineDescriptor): Promise<GPURenderPipeline>;
	createCommandEncoder(descriptor?: { label?: string }): GPUCommandEncoder;
	createRenderBundleEncoder?(descriptor: GPURenderBundleEncoderDescriptor): GPURenderBundleEncoder;
	createQuerySet?(descriptor: GPUQuerySetDescriptor): GPUQuerySet;
	pushErrorScope?(filter: 'validation' | 'out-of-memory' | 'internal'): void;
	popErrorScope?(): Promise<GPUError | null>;
	addEventListener?(type: 'uncapturederror', listener: (event: GPUUncapturedErrorEvent) => void): void;
	removeEventListener?(type: 'uncapturederror', listener: (event: GPUUncapturedErrorEvent) => void): void;
}

interface GPUQueue {
	submit(commandBuffers: Iterable<GPUCommandBuffer>): void;
	onSubmittedWorkDone(): Promise<void>;
	writeBuffer(
		buffer: GPUBuffer,
		bufferOffset: GPUSize64,
		data: ArrayBufferView | ArrayBuffer,
		dataOffset?: GPUSize64,
		size?: GPUSize64,
	): void;
	writeTexture(
		destination: GPUImageCopyTexture,
		data: ArrayBufferView | ArrayBuffer,
		dataLayout: GPUImageDataLayout,
		size: GPUExtent3D,
	): void;
	copyExternalImageToTexture(
		source: GPUImageCopyExternalImage,
		destination: GPUImageCopyTextureTagged,
		copySize: GPUExtent3D,
	): void;
}

interface GPUCanvasConfiguration {
	device: GPUDevice;
	format: GPUTextureFormat;
	usage?: GPUFlagsConstant;
	viewFormats?: Iterable<GPUTextureFormat>;
	colorSpace?: PredefinedColorSpace;
	alphaMode?: GPUCanvasAlphaMode;
}

interface GPUCanvasContext {
	readonly canvas: HTMLCanvasElement | OffscreenCanvas;
	configure(configuration: GPUCanvasConfiguration): void;
	unconfigure(): void;
	getCurrentTexture(): GPUTexture;
}

interface GPUBufferDescriptor {
	label?: string;
	size: GPUSize64;
	usage: GPUFlagsConstant;
	mappedAtCreation?: boolean;
}

interface GPUBuffer {
	readonly label: string;
	readonly size: GPUSize64;
	readonly usage: GPUFlagsConstant;
	readonly mapState?: 'unmapped' | 'pending' | 'mapped';
	mapAsync(mode: GPUFlagsConstant, offset?: GPUSize64, size?: GPUSize64): Promise<void>;
	getMappedRange(offset?: GPUSize64, size?: GPUSize64): ArrayBuffer;
	unmap(): void;
	destroy(): void;
}

interface GPUTextureDescriptor {
	label?: string;
	size: GPUExtent3D;
	mipLevelCount?: GPUIntegerCoordinate;
	sampleCount?: GPUSize32;
	dimension?: GPUTextureDimension;
	format: GPUTextureFormat;
	usage: GPUFlagsConstant;
	viewFormats?: Iterable<GPUTextureFormat>;
}

interface GPUTextureViewDescriptor {
	label?: string;
	format?: GPUTextureFormat;
	dimension?: GPUTextureViewDimension;
	aspect?: GPUTextureAspect;
	baseMipLevel?: GPUIntegerCoordinate;
	mipLevelCount?: GPUIntegerCoordinate;
	baseArrayLayer?: GPUIntegerCoordinate;
	arrayLayerCount?: GPUIntegerCoordinate;
}

interface GPUTexture {
	readonly label: string;
	readonly width: GPUIntegerCoordinate;
	readonly height: GPUIntegerCoordinate;
	readonly depthOrArrayLayers: GPUIntegerCoordinate;
	readonly mipLevelCount: GPUIntegerCoordinate;
	readonly sampleCount: GPUSize32;
	readonly dimension: GPUTextureDimension;
	readonly format: GPUTextureFormat;
	readonly usage: GPUFlagsConstant;
	createView(descriptor?: GPUTextureViewDescriptor): GPUTextureView;
	destroy(): void;
}

interface GPUTextureView {
	readonly label?: string;
}

interface GPUSamplerDescriptor {
	label?: string;
	addressModeU?: GPUAddressMode;
	addressModeV?: GPUAddressMode;
	addressModeW?: GPUAddressMode;
	magFilter?: GPUFilterMode;
	minFilter?: GPUFilterMode;
	mipmapFilter?: GPUMipmapFilterMode;
	lodMinClamp?: number;
	lodMaxClamp?: number;
	compare?: GPUCompareFunction;
	maxAnisotropy?: number;
}

interface GPUSampler {
	readonly label?: string;
}

interface GPUBindGroupLayoutEntry {
	binding: GPUIndex32;
	visibility: GPUFlagsConstant;
	buffer?: {
		type?: GPUBufferBindingType;
		hasDynamicOffset?: boolean;
		minBindingSize?: GPUSize64;
	};
	sampler?: {
		type?: GPUSamplerBindingType;
	};
	texture?: {
		sampleType?: GPUTextureSampleType;
		viewDimension?: GPUTextureViewDimension;
		multisampled?: boolean;
	};
	storageTexture?: {
		access?: GPUStorageTextureAccess;
		format: GPUTextureFormat;
		viewDimension?: GPUTextureViewDimension;
	};
}

interface GPUBindGroupLayoutDescriptor {
	label?: string;
	entries: Iterable<GPUBindGroupLayoutEntry>;
}

interface GPUBindGroupLayout {
	readonly label?: string;
}

interface GPUPipelineLayoutDescriptor {
	label?: string;
	bindGroupLayouts: Iterable<GPUBindGroupLayout | null>;
}

interface GPUPipelineLayout {
	readonly label?: string;
}

interface GPUBufferBinding {
	buffer: GPUBuffer;
	offset?: GPUSize64;
	size?: GPUSize64;
}

type GPUBindingResource = GPUSampler | GPUTextureView | GPUBufferBinding;

interface GPUBindGroupEntry {
	binding: GPUIndex32;
	resource: GPUBindingResource;
}

interface GPUBindGroupDescriptor {
	label?: string;
	layout: GPUBindGroupLayout;
	entries: Iterable<GPUBindGroupEntry>;
}

interface GPUBindGroup {
	readonly label?: string;
}

interface GPUShaderModuleDescriptor {
	label?: string;
	code: string;
}

interface GPUCompilationMessage {
	readonly message: string;
	readonly type: 'error' | 'warning' | 'info';
	readonly lineNum: number;
	readonly linePos: number;
	readonly offset: number;
	readonly length: number;
}

interface GPUCompilationInfo {
	readonly messages: readonly GPUCompilationMessage[];
}

interface GPUShaderModule {
	readonly label?: string;
	getCompilationInfo?(): Promise<GPUCompilationInfo>;
}

interface GPUProgrammableStage {
	module: GPUShaderModule;
	entryPoint?: string;
	constants?: Record<string, number>;
}

interface GPUVertexAttribute {
	format: GPUVertexFormat;
	offset: GPUSize64;
	shaderLocation: GPUIndex32;
}

interface GPUVertexBufferLayout {
	arrayStride: GPUSize64;
	stepMode?: GPUVertexStepMode;
	attributes: Iterable<GPUVertexAttribute>;
}

interface GPUVertexState extends GPUProgrammableStage {
	buffers?: Iterable<GPUVertexBufferLayout | null>;
}

interface GPUPrimitiveState {
	topology?: GPUPrimitiveTopology;
	stripIndexFormat?: GPUIndexFormat;
	frontFace?: GPUFrontFace;
	cullMode?: GPUCullMode;
	unclippedDepth?: boolean;
}

interface GPUDepthStencilState {
	format: GPUTextureFormat;
	depthWriteEnabled?: boolean;
	depthCompare?: GPUCompareFunction;
	depthBias?: number;
	depthBiasSlopeScale?: number;
	depthBiasClamp?: number;
}

interface GPUMultisampleState {
	count?: GPUSize32;
	mask?: number;
	alphaToCoverageEnabled?: boolean;
}

interface GPUBlendComponent {
	operation?: GPUBlendOperation;
	srcFactor?: GPUBlendFactor;
	dstFactor?: GPUBlendFactor;
}

interface GPUBlendState {
	color: GPUBlendComponent;
	alpha: GPUBlendComponent;
}

interface GPUColorTargetState {
	format: GPUTextureFormat;
	blend?: GPUBlendState;
	writeMask?: GPUFlagsConstant;
}

interface GPUFragmentState extends GPUProgrammableStage {
	targets: Iterable<GPUColorTargetState | null>;
}

interface GPURenderPipelineDescriptor {
	label?: string;
	layout: GPUPipelineLayout | 'auto';
	vertex: GPUVertexState;
	primitive?: GPUPrimitiveState;
	depthStencil?: GPUDepthStencilState;
	multisample?: GPUMultisampleState;
	fragment?: GPUFragmentState;
}

interface GPURenderPipeline {
	readonly label?: string;
	getBindGroupLayout(index: number): GPUBindGroupLayout;
}

interface GPUComputePipelineDescriptor {
	label?: string;
	layout: GPUPipelineLayout | 'auto';
	compute: GPUProgrammableStage;
}

interface GPUComputePipeline {
	readonly label?: string;
	getBindGroupLayout(index: number): GPUBindGroupLayout;
}

interface GPUImageCopyTexture {
	texture: GPUTexture;
	mipLevel?: GPUIntegerCoordinate;
	origin?: GPUOrigin3D;
	aspect?: GPUTextureAspect;
}

interface GPUImageCopyTextureTagged extends GPUImageCopyTexture {
	colorSpace?: PredefinedColorSpace;
	premultipliedAlpha?: boolean;
}

interface GPUImageCopyBuffer {
	buffer: GPUBuffer;
	offset?: GPUSize64;
	bytesPerRow?: GPUSize32;
	rowsPerImage?: GPUSize32;
}

interface GPUImageDataLayout {
	offset?: GPUSize64;
	bytesPerRow?: GPUSize32;
	rowsPerImage?: GPUSize32;
}

interface GPUImageCopyExternalImage {
	source: ImageBitmap | HTMLImageElement | HTMLCanvasElement | OffscreenCanvas | HTMLVideoElement;
	origin?: GPUOrigin2D;
	flipY?: boolean;
}

interface GPURenderPassColorAttachment {
	view: GPUTextureView;
	resolveTarget?: GPUTextureView;
	clearValue?: GPUColor;
	loadOp: GPULoadOp;
	storeOp: GPUStoreOp;
}

interface GPURenderPassDepthStencilAttachment {
	view: GPUTextureView;
	depthClearValue?: number;
	depthLoadOp?: GPULoadOp;
	depthStoreOp?: GPUStoreOp;
	depthReadOnly?: boolean;
	stencilClearValue?: number;
	stencilLoadOp?: GPULoadOp;
	stencilStoreOp?: GPUStoreOp;
	stencilReadOnly?: boolean;
}

interface GPURenderPassDescriptor {
	label?: string;
	colorAttachments: Iterable<GPURenderPassColorAttachment | null>;
	depthStencilAttachment?: GPURenderPassDepthStencilAttachment;
	timestampWrites?: GPURenderPassTimestampWrites;
}

interface GPUCommandBuffer {
	readonly label?: string;
}

interface GPUCommandEncoder {
	beginRenderPass(descriptor: GPURenderPassDescriptor): GPURenderPassEncoder;
	beginComputePass(descriptor?: GPUComputePassDescriptor): GPUComputePassEncoder;
	copyBufferToBuffer(
		source: GPUBuffer,
		sourceOffset: GPUSize64,
		destination: GPUBuffer,
		destinationOffset: GPUSize64,
		size: GPUSize64,
	): void;
	copyBufferToTexture(
		source: GPUImageCopyBuffer,
		destination: GPUImageCopyTexture,
		copySize: GPUExtent3D,
	): void;
	copyTextureToBuffer(
		source: GPUImageCopyTexture,
		destination: GPUImageCopyBuffer,
		copySize: GPUExtent3D,
	): void;
	copyTextureToTexture(
		source: GPUImageCopyTexture,
		destination: GPUImageCopyTexture,
		copySize: GPUExtent3D,
	): void;
	resolveQuerySet?(
		querySet: GPUQuerySet,
		firstQuery: GPUSize32,
		queryCount: GPUSize32,
		destination: GPUBuffer,
		destinationOffset: GPUSize64,
	): void;
	finish(descriptor?: { label?: string }): GPUCommandBuffer;
}

interface GPURenderBundle {
	readonly label?: string;
}

interface GPURenderBundleEncoderDescriptor {
	label?: string;
	colorFormats: Iterable<GPUTextureFormat | null>;
	depthStencilFormat?: GPUTextureFormat;
	sampleCount?: GPUSize32;
	depthReadOnly?: boolean;
	stencilReadOnly?: boolean;
}

interface GPURenderBundleEncoder {
	setPipeline(pipeline: GPURenderPipeline): void;
	setBindGroup(index: GPUIndex32, bindGroup: GPUBindGroup | null, dynamicOffsets?: Iterable<number>): void;
	setVertexBuffer(slot: GPUIndex32, buffer: GPUBuffer | null, offset?: GPUSize64, size?: GPUSize64): void;
	setIndexBuffer(buffer: GPUBuffer, indexFormat: GPUIndexFormat, offset?: GPUSize64, size?: GPUSize64): void;
	draw(vertexCount: GPUSize32, instanceCount?: GPUSize32, firstVertex?: GPUSize32, firstInstance?: GPUSize32): void;
	drawIndexed(
		indexCount: GPUSize32,
		instanceCount?: GPUSize32,
		firstIndex?: GPUSize32,
		baseVertex?: GPUSignedOffset32,
		firstInstance?: GPUSize32,
	): void;
	finish(descriptor?: { label?: string }): GPURenderBundle;
}

interface GPURenderPassEncoder {
	setPipeline(pipeline: GPURenderPipeline): void;
	setBindGroup(index: GPUIndex32, bindGroup: GPUBindGroup | null, dynamicOffsets?: Iterable<number>): void;
	setVertexBuffer(slot: GPUIndex32, buffer: GPUBuffer | null, offset?: GPUSize64, size?: GPUSize64): void;
	setIndexBuffer(buffer: GPUBuffer, indexFormat: GPUIndexFormat, offset?: GPUSize64, size?: GPUSize64): void;
	setViewport(x: number, y: number, width: number, height: number, minDepth: number, maxDepth: number): void;
	setScissorRect(x: GPUIntegerCoordinate, y: GPUIntegerCoordinate, width: GPUIntegerCoordinate, height: GPUIntegerCoordinate): void;
	draw(vertexCount: GPUSize32, instanceCount?: GPUSize32, firstVertex?: GPUSize32, firstInstance?: GPUSize32): void;
	drawIndexed(
		indexCount: GPUSize32,
		instanceCount?: GPUSize32,
		firstIndex?: GPUSize32,
		baseVertex?: GPUSignedOffset32,
		firstInstance?: GPUSize32,
	): void;
	executeBundles?(bundles: Iterable<GPURenderBundle>): void;
	end(): void;
}

interface GPUComputePassEncoder {
	setPipeline(pipeline: GPUComputePipeline): void;
	setBindGroup(index: GPUIndex32, bindGroup: GPUBindGroup | null, dynamicOffsets?: Iterable<number>): void;
	dispatchWorkgroups(workgroupCountX: GPUSize32, workgroupCountY?: GPUSize32, workgroupCountZ?: GPUSize32): void;
	end(): void;
}

interface Navigator {
	readonly gpu?: GPU;
}

interface HTMLCanvasElement {
	getContext(contextId: 'webgpu'): GPUCanvasContext | null;
}

interface OffscreenCanvas {
	getContext(contextId: 'webgpu'): GPUCanvasContext | null;
}
