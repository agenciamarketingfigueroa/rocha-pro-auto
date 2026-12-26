// MobileNet v1 0.50, ImageNet, average pooling before the classifier.
// Both offline indexing and Safari use RGB 224x224 normalized to [-1, 1].
export const MODEL_SIZE=224;
export async function imageEmbedding(tf,model,rgb) {
  const result=tf.tidy(()=>{
    const input=tf.tensor4d(rgb,[1,MODEL_SIZE,MODEL_SIZE,3],'float32').div(127.5).sub(1);
    return model.predict(input);
  });
  try {
    const features=await result.data(),maximum=Math.max(...features);
    if(!maximum||features.length!==512)return null;
    return btoa(String.fromCharCode(...features.map(x=>Math.round(x*255/maximum))));
  } finally {result.dispose();}
}
