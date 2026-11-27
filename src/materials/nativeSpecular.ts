/** UE's Specular input sets dielectric F0; grazing reflectance uses the final metal-blended F0. */
export function nativeSpecular(input: string): string {
	return `#include <lights_physical_fragment>
material.specularColor = vec3(0.08 * clamp(${input}, 0.0, 1.0));
material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);
material.specularF90 = saturate(50.0 * material.specularColorBlended.g);`;
}
