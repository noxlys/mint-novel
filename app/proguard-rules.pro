# kotlinx.serialization：保留生成的 serializer 与 @Serializable 类字段
-keepattributes *Annotation*, InnerClasses, Signature
-keepclassmembers class **$$serializer { *; }
-keepclasseswithmembers class ** {
    @kotlinx.serialization.Serializable <fields>;
}
-keep,includedescriptorclasses class com.pageturn.reader.**$$serializer { *; }
