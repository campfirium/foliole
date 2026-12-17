package com.foliole.android.framed;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.Test;

public final class FramedSyncResourceFilesTest {
    @Test
    public void verifiesContentHashAndRoleBeforeChoosingCanonicalKey() throws Exception {
        File root = Files.createTempDirectory("foliole-framed-resource").toFile();
        try {
            File pdf = new File(root, "resource.partial");
            byte[] bytes = "%PDF-1.7\nresource".getBytes();
            Files.write(pdf.toPath(), bytes);
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(bytes);

            assertEquals(FramedSyncResourceFiles.hex(hash) + ".pdf",
                FramedSyncResourceFiles.verify(pdf, hash, bytes.length, 3));
            assertNull(FramedSyncResourceFiles.verify(pdf, hash, bytes.length, 2));
            assertNull(FramedSyncResourceFiles.verify(pdf, new byte[32], bytes.length, 3));
        } finally {
            delete(root);
        }
    }

    @Test
    public void recognizesEpubFromItsRequiredMimetypeEntry() throws Exception {
        File root = Files.createTempDirectory("foliole-framed-epub").toFile();
        try {
            File epub = new File(root, "book.partial");
            try (ZipOutputStream output = new ZipOutputStream(new FileOutputStream(epub))) {
                output.putNextEntry(new ZipEntry("mimetype"));
                output.write("application/epub+zip".getBytes());
                output.closeEntry();
            }
            byte[] bytes = Files.readAllBytes(epub.toPath());
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(bytes);
            assertEquals(FramedSyncResourceFiles.hex(hash) + ".epub",
                FramedSyncResourceFiles.verify(epub, hash, bytes.length, 4));
        } finally {
            delete(root);
        }
    }

    @Test
    public void recognizesSanitizedSvgFromItsRootElement() throws Exception {
        File root = Files.createTempDirectory("foliole-framed-svg").toFile();
        try {
            byte[] svg = "<svg xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M0 0\"/></svg>".getBytes("UTF-8");
            File image = new File(root, "image.partial");
            Files.write(image.toPath(), svg);
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(svg);
            assertEquals(FramedSyncResourceFiles.hex(hash) + ".svg", FramedSyncResourceFiles.verify(image, hash, svg.length, 2));
        } finally {
            delete(root);
        }
    }

    @Test
    public void recognizesAvifAndBmpImagesFromTheirHeaders() throws Exception {
        File root = Files.createTempDirectory("foliole-framed-image").toFile();
        try {
            byte[] avif = { 0, 0, 0, 20, 'f', 't', 'y', 'p', 'm', 'i', 'f', '1', 0, 0, 0, 0, 'a', 'v', 'i', 'f' };
            byte[] bmp = new byte[60];
            bmp[0] = 'B';
            bmp[1] = 'M';
            bmp[10] = 54;
            bmp[14] = 40;
            for (byte[] bytes : new byte[][] { avif, bmp }) {
                File image = new File(root, "image.partial");
                Files.write(image.toPath(), bytes);
                byte[] hash = MessageDigest.getInstance("SHA-256").digest(bytes);
                assertEquals(FramedSyncResourceFiles.hex(hash) + (bytes == avif ? ".avif" : ".bmp"),
                    FramedSyncResourceFiles.verify(image, hash, bytes.length, 2));
            }
        } finally {
            delete(root);
        }
    }

    @Test
    public void publishesByDurableCopyWithoutConsumingTheRetryablePartial() throws Exception {
        File root = Files.createTempDirectory("foliole-framed-publication").toFile();
        try {
            File partial = new File(root, "resource.partial");
            File target = new File(root, "resource.pdf");
            File publication = new File(root, "resource.publish");
            byte[] bytes = "%PDF-1.7\nresource".getBytes();
            Files.write(partial.toPath(), bytes);

            assertTrue(FramedSyncResourceFiles.copyForPublication(
                partial, target, publication));
            assertTrue(partial.isFile());
            assertArrayEquals(bytes, Files.readAllBytes(target.toPath()));
            assertFalse(publication.exists());
            assertFalse(FramedSyncResourceFiles.copyForPublication(
                partial, target, publication));
        } finally {
            delete(root);
        }
    }

    private static void delete(File file) {
        File[] children = file.listFiles();
        if (children != null) for (File child : children) delete(child);
        file.delete();
    }
}
